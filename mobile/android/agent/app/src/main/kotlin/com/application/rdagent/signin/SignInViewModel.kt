package com.application.rdagent.signin

import android.content.Context
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.application.rdagent.AppMessageSet
import com.application.rdagent.AppStrings
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.api.generated.AppChallengeResponseStatus
import dev.rd.kit.core.log.Diagnostics
import dev.rd.kit.core.log.SessionEndInfo
import com.application.rdagent.common.api.generated.AppBindDeviceRequest
import com.application.rdagent.common.api.generated.AppBindDeviceResponsePin
import com.application.rdagent.common.api.generated.AppLoginRequest
import com.application.rdagent.common.api.generated.AppLoginRequestCaptcha
import com.application.rdagent.common.api.generated.AppLoginResponseMethod
import com.application.rdagent.common.api.generated.AppOtpVerifyRequest
import com.application.rdagent.common.api.generated.AppRecoverPasswordRequest
import com.application.rdagent.common.api.generated.AppRecoverPasswordRequestCaptcha
import com.application.rdagent.common.api.generated.AppResetPasswordRequest
import com.application.rdagent.common.api.generated.AppResetPasswordRequestSecret
import com.application.rdagent.common.api.generated.AppResetPasswordRequestSecretType
import com.application.rdagent.common.api.generated.AppSetupPinRequest
import com.application.rdagent.common.api.generated.AppVerifyRecoveryPasswordRequest
import com.application.rdagent.common.auth.NewPasswordRule
import com.application.rdagent.common.session.AgentSessionManager
import com.application.rdagent.common.session.AppAuthApi
import com.application.rdagent.common.session.AppAuthException
import com.application.rdagent.common.session.DeviceKeys
import com.application.rdagent.common.session.TokenStore
import java.security.Signature
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * State machine for splash → sign in → OTP / SIM unavailable → device bind → PIN setup →
 * biometric offer → unlock.
 *
 * Security: passwords, OTPs, and PINs are NEVER written to [SavedStateHandle].
 */
class SignInViewModel(
    private val savedStateHandle: SavedStateHandle,
    private val authApi: AppAuthApi,
    private val session: AgentSessionManager,
    private val tokenStore: TokenStore,
    private val deviceKeys: DeviceKeys,
    private val deviceModel: String,
    private val appVersion: String,
    private val biometricHardwareAvailable: () -> Boolean,
    private val onDeviceBound: (String) -> Unit = {},
    private val onTpinSetupRequiredChanged: (Boolean) -> Unit = {},
    initialSessionNotice: String? = null,
    private val langProvider: () -> String = { "en" },
    private val simBindingProvider: SimBindingProvider = AndroidSimBindingProvider(),
    private val pollDelayMs: Long = 10_000L,
    private val maxPollAttempts: Int = 3,
) : ViewModel() {

    private fun strings(): AppMessageSet = AppStrings.forLang(langProvider())

    private val mutableState = MutableStateFlow(restoreState(initialSessionNotice))
    val state: StateFlow<SignInUiState> = mutableState.asStateFlow()

    // In-memory only: recovery tokens and identifiers are never written to SavedStateHandle.
    private var recoveryMobile: String? = null
    private var recoveryId: String? = null
    private var recoveryResetToken: String? = null

    fun bootstrap() {
        val current = mutableState.value
        if (current.step != SignInStep.SPLASH) {
            if (current.step == SignInStep.SIGN_IN && current.captchaId == null) {
                refreshCaptcha()
            }
            return
        }
        when (session.state.value) {
            is SessionState.Active -> updateState { copy(authenticated = true, loading = false) }
            SessionState.Locked -> goTo(
                SignInStep.UNLOCK,
                biometricEnabled = tokenStore.biometricEnabled,
                biometricHardwareAvailable = biometricHardwareAvailable(),
            )
            SessionState.SignedOut -> {
                goTo(SignInStep.SIGN_IN)
                refreshCaptcha()
            }
        }
    }

    fun onSessionStateChanged(sessionState: SessionState, notice: String? = null) {
        when (sessionState) {
            is SessionState.Active -> Unit
            SessionState.Locked -> {
                if (mutableState.value.authenticated) {
                    updateState {
                        copy(
                            authenticated = false,
                            step = SignInStep.UNLOCK,
                            loading = false,
                            unlockError = null,
                            attemptsLeft = null,
                            biometricEnabled = tokenStore.biometricEnabled,
                            biometricHardwareAvailable = biometricHardwareAvailable(),
                            sessionNotice = notice ?: sessionNotice,
                        )
                    }
                    persistStepState()
                }
            }
            SessionState.SignedOut -> {
                val step = mutableState.value.step
                if (mutableState.value.authenticated || step == SignInStep.UNLOCK || step == SignInStep.BIOMETRIC_OFFER) {
                    Diagnostics.shared.sessionEnded(SessionEndInfo(source = "signed_out_from_${step.name.lowercase()}"))
                    updateState {
                        copy(
                            authenticated = false,
                            step = SignInStep.SIGN_IN,
                            loading = false,
                            sessionNotice = notice ?: strings().sessionExpiredDefault,
                            unlockError = null,
                            attemptsLeft = null,
                            forgotPinMode = false,
                        )
                    }
                    persistStepState()
                    refreshCaptcha()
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
                        captchaExpiresInSeconds = captcha.expiresIn.toInt(),
                        captchaLoading = false,
                    )
                }
            } catch (error: AppAuthException) {
                updateState {
                    copy(
                        captchaLoading = false,
                        outcomeError = OutcomeError(
                            title = strings().signInErrorTitle,
                            message = error.message.ifBlank { strings().captchaLoadFailed },
                            code = error.code,
                            requestId = error.requestId,
                        ),
                    )
                }
            } catch (_: Exception) {
                updateState {
                    copy(
                        captchaLoading = false,
                        outcomeError = OutcomeError(
                            title = strings().signInErrorTitle,
                            message = strings().captchaLoadFailed,
                        ),
                    )
                }
            }
        }
    }

    fun submitLogin(mobile: String, password: String, captchaAnswer: String) {
        val trimmedMobile = mobile.trim()
        val trimmedCaptcha = captchaAnswer.trim()

        val mobileError = if (!MOBILE_REGEX.matches(trimmedMobile)) strings().mobileErrorInvalid else null
        val passwordError = if (password.isEmpty()) strings().passwordErrorEmpty else null
        val captchaError = if (trimmedCaptcha.isEmpty()) strings().captchaErrorEmpty else null

        if (mobileError != null || passwordError != null || captchaError != null) {
            updateState {
                copy(
                    mobileError = mobileError,
                    passwordError = passwordError,
                    captchaError = captchaError,
                )
            }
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
                    passwordError = null,
                    captchaError = null,
                    sessionNotice = null,
                )
            }
            try {
                val resp = authApi.login(
                    AppLoginRequest(
                        mobile = trimmedMobile,
                        password = password,
                        captcha = AppLoginRequestCaptcha(id = captchaId, answer = trimmedCaptcha),
                        installId = tokenStore.installId,
                    ),
                )
                if (resp.method == AppLoginResponseMethod.SIM_BINDING) {
                    updateState {
                        copy(
                            step = SignInStep.SIM_BINDING_DISCLOSURE,
                            loading = false,
                            challengeId = resp.challengeId,
                            maskedMobile = resp.maskedMobile,
                            simBindingDestination = resp.simBinding?.destination,
                            simBindingPayload = resp.simBinding?.payload,
                            simSlots = emptyList(),
                            selectedSimSubscriptionId = null,
                            simBindingPermissionDenied = false,
                            simBindingError = null,
                            simBindingAttempt = 0,
                            simBindingMaxAttempts = maxPollAttempts,
                        )
                    }
                } else {
                    updateState {
                        copy(
                            step = SignInStep.OTP,
                            loading = false,
                            challengeId = resp.challengeId,
                            maskedMobile = resp.maskedMobile,
                            resendInSeconds = DEFAULT_RESEND_SECONDS,
                            sendsLeft = DEFAULT_SENDS_LEFT,
                            otpError = null,
                            attemptsLeft = null,
                        )
                    }
                }
                persistStepState()
            } catch (error: AppAuthException) {
                handleLoginError(error)
            }
        }
    }

    private fun showUpdateRequired() {
        updateState { copy(loading = false, updateRequired = true) }
    }

    private fun handleLoginError(error: AppAuthException) {
        if (error.updateRequired) return showUpdateRequired()
        when (error.code) {
            "INVALID_CREDENTIALS" -> {
                updateState {
                    copy(
                        loading = false,
                        passwordError = strings().invalidCredentials,
                    )
                }
                refreshCaptcha()
            }
            "CAPTCHA_INVALID" -> {
                updateState {
                    copy(
                        loading = false,
                        captchaError = error.message,
                    )
                }
                refreshCaptcha(clearError = false)
            }
            "TEMPORARY_PASSWORD_EXPIRED" -> {
                updateState {
                    copy(
                        loading = false,
                        outcomeError = OutcomeError(
                            title = strings().signInErrorTitle,
                            message = error.message,
                            code = error.code,
                            requestId = error.requestId,
                        ),
                    )
                }
                refreshCaptcha()
            }
            else -> {
                updateState {
                    copy(
                        loading = false,
                        outcomeError = OutcomeError(
                            title = strings().signInErrorTitle,
                            message = error.message,
                            code = error.code,
                            requestId = error.requestId,
                        ),
                    )
                }
                if (error.status == 429 || error.code.contains("RATE", ignoreCase = true)) {
                    // Keep captcha text; backend rate-limit message is shown verbatim in dialog.
                } else {
                    refreshCaptcha()
                }
            }
        }
    }

    fun onSimBindingPermissionsResult(context: Context, granted: Boolean) {
        if (!granted || !simBindingProvider.hasPermissions(context)) {
            updateState {
                copy(
                    simBindingPermissionDenied = true,
                    simBindingError = strings().simBindingPermissionDeniedMessage,
                )
            }
            return
        }
        val sims = simBindingProvider.activeSims(context)
        if (sims.isEmpty()) {
            updateState {
                copy(
                    step = SignInStep.SIM_BINDING_SIM_SELECT,
                    simBindingPermissionDenied = false,
                    simSlots = emptyList(),
                    selectedSimSubscriptionId = null,
                    simBindingError = strings().simBindingNoSimError,
                )
            }
            return
        }
        updateState {
            copy(
                step = SignInStep.SIM_BINDING_SIM_SELECT,
                simBindingPermissionDenied = false,
                simSlots = sims,
                selectedSimSubscriptionId = sims.first().subscriptionId,
                simBindingError = null,
            )
        }
        persistStepState()
    }

    fun onSelectSim(subscriptionId: Int) {
        updateState {
            copy(
                selectedSimSubscriptionId = subscriptionId,
                simBindingError = null,
            )
        }
    }

    fun sendSimBindingSms(context: Context) {
        val current = mutableState.value
        val challengeId = current.challengeId
        val destination = current.simBindingDestination
        val payload = current.simBindingPayload
        val subscriptionId = current.selectedSimSubscriptionId
        if (challengeId.isNullOrBlank() || destination.isNullOrBlank() || payload.isNullOrBlank()) {
            goToSignInWithError(strings().sessionExpiredDefault, "missing_sim_challenge")
            return
        }
        if (subscriptionId == null) {
            updateState { copy(simBindingError = strings().simBindingNoSimError) }
            return
        }
        viewModelScope.launch {
            updateState {
                copy(
                    step = SignInStep.SIM_BINDING_POLLING,
                    loading = true,
                    simBindingError = null,
                    simBindingAttempt = 0,
                    simBindingMaxAttempts = maxPollAttempts,
                )
            }
            when (val sent = simBindingProvider.sendBindingSms(context, subscriptionId, destination, payload, challengeId)) {
                is SmsSendResult.Failed -> {
                    updateState {
                        copy(
                            loading = false,
                            simBindingError = sent.reason,
                        )
                    }
                    return@launch
                }
                SmsSendResult.Sent -> Unit
            }
            pollSimBindingStatus(challengeId)
        }
    }

    fun retrySimBindingPolling() {
        val challengeId = mutableState.value.challengeId
        if (challengeId.isNullOrBlank()) {
            goToSignInWithError(strings().sessionExpiredDefault, "missing_sim_challenge")
            return
        }
        viewModelScope.launch {
            updateState {
                copy(
                    loading = true,
                    simBindingError = null,
                    simBindingAttempt = 0,
                )
            }
            pollSimBindingStatus(challengeId)
        }
    }

    private suspend fun pollSimBindingStatus(challengeId: String) {
        for (attempt in 1..maxPollAttempts) {
            updateState { copy(simBindingAttempt = attempt) }
            try {
                val resp = authApi.challenge(challengeId)
                when (resp.status) {
                    AppChallengeResponseStatus.VERIFIED -> {
                        bindDeviceInternal(challengeId)
                        return
                    }
                    AppChallengeResponseStatus.MISMATCH -> {
                        updateState {
                            copy(
                                loading = false,
                                simBindingError = strings().simBindingMismatchError,
                            )
                        }
                        return
                    }
                    AppChallengeResponseStatus.EXPIRED -> {
                        updateState {
                            copy(
                                loading = false,
                                simBindingError = strings().simBindingExpiredError,
                            )
                        }
                        return
                    }
                    AppChallengeResponseStatus.PENDING -> {
                        if (attempt < maxPollAttempts) {
                            delay(pollDelayMs)
                        }
                    }
                }
            } catch (error: AppAuthException) {
                updateState {
                    copy(
                        loading = false,
                        simBindingError = error.message,
                    )
                }
                return
            }
        }
        updateState {
            copy(
                loading = false,
                simBindingError = strings().simBindingTimeoutError,
            )
        }
    }

    fun fallbackToSmsOtp() {
        val challengeId = mutableState.value.challengeId
        if (challengeId.isNullOrBlank()) {
            backToSignIn()
            return
        }
        viewModelScope.launch {
            updateState { copy(loading = true, simBindingError = null) }
            try {
                val resp = authApi.fallbackToSmsOtp(challengeId)
                updateState {
                    copy(
                        step = SignInStep.OTP,
                        loading = false,
                        resendInSeconds = resp.resendIn?.toInt() ?: DEFAULT_RESEND_SECONDS,
                        sendsLeft = resp.sendsLeft.toInt(),
                        otpError = null,
                        attemptsLeft = null,
                        simBindingError = null,
                    )
                }
                persistStepState()
            } catch (error: AppAuthException) {
                updateState {
                    copy(
                        loading = false,
                        step = SignInStep.SIGN_IN,
                        challengeId = null,
                        simBindingDestination = null,
                        simBindingPayload = null,
                        simBindingError = null,
                        outcomeError = OutcomeError(
                            title = strings().otpErrorTitle,
                            message = if (error.code == "APP_CHALLENGE_INVALID") strings().sessionExpiredDefault else error.message,
                            code = error.code,
                            requestId = error.requestId,
                        ),
                    )
                }
                persistStepState()
                refreshCaptcha()
            }
        }
    }

    fun submitOtp(code: String) {
        val digits = code.filter(Char::isDigit)
        if (digits.length != 6) {
            updateState { copy(otpError = strings().otpErrorInvalidLength) }
            return
        }
        val challengeId = mutableState.value.challengeId
        if (challengeId.isNullOrBlank()) {
            goToSignInWithError(strings().sessionExpiredDefault, "missing_challenge")
            return
        }
        viewModelScope.launch {
            updateState { copy(loading = true, otpError = null, attemptsLeft = null) }
            try {
                authApi.verifyOtp(challengeId, AppOtpVerifyRequest(code = digits))
                bindDeviceInternal(challengeId)
            } catch (error: AppAuthException) {
                when (error.code) {
                    "OTP_INVALID" -> updateState {
                        copy(
                            loading = false,
                            otpError = error.message,
                            attemptsLeft = error.attemptsLeft,
                        )
                    }
                    "OTP_EXPIRED", "OTP_LIMIT_REACHED" -> {
                        updateState {
                            copy(
                                loading = false,
                                step = SignInStep.SIGN_IN,
                                challengeId = null,
                                otpError = null,
                                attemptsLeft = null,
                                outcomeError = OutcomeError(
                                    title = strings().otpErrorTitle,
                                    message = error.message,
                                    code = error.code,
                                    requestId = error.requestId,
                                ),
                            )
                        }
                        persistStepState()
                        refreshCaptcha()
                    }
                    else -> updateState {
                        copy(
                            loading = false,
                            outcomeError = OutcomeError(
                                title = strings().otpErrorTitle,
                                message = error.message,
                                code = error.code,
                                requestId = error.requestId,
                            ),
                        )
                    }
                }
            }
        }
    }

    fun resendOtp() {
        val challengeId = mutableState.value.challengeId ?: return
        viewModelScope.launch {
            updateState { copy(loading = true, otpError = null) }
            try {
                val resp = authApi.resendOtp(challengeId)
                updateState {
                    copy(
                        loading = false,
                        resendInSeconds = resp.resendIn?.toInt(),
                        sendsLeft = resp.sendsLeft.toInt(),
                    )
                }
                persistStepState()
            } catch (error: AppAuthException) {
                when (error.code) {
                    "OTP_LIMIT_REACHED", "OTP_EXPIRED" -> {
                        updateState {
                            copy(
                                loading = false,
                                step = SignInStep.SIGN_IN,
                                challengeId = null,
                                outcomeError = OutcomeError(
                                    title = strings().otpErrorTitle,
                                    message = error.message,
                                    code = error.code,
                                    requestId = error.requestId,
                                ),
                            )
                        }
                        persistStepState()
                        refreshCaptcha()
                    }
                    else -> updateState {
                        copy(
                            loading = false,
                            outcomeError = OutcomeError(
                                title = strings().otpErrorTitle,
                                message = error.message,
                                code = error.code,
                                requestId = error.requestId,
                            ),
                        )
                    }
                }
            }
        }
    }

    private suspend fun bindDeviceInternal(challengeId: String) {
        updateState { copy(step = SignInStep.BIND_DEVICE, loading = true) }
        persistStepState()
        try {
            deviceKeys.resetDeviceKey()
            val publicKey = deviceKeys.devicePublicKeySpki()
            val resp = authApi.bindDevice(
                AppBindDeviceRequest(
                    challengeId = challengeId,
                    installId = tokenStore.installId,
                    publicKey = publicKey,
                    model = deviceModel,
                    appVersion = appVersion,
                ),
            )
            tokenStore.deviceId = resp.deviceId
            onDeviceBound(resp.deviceId)
            onTpinSetupRequiredChanged(resp.tpinSetupRequired)

            val nextStep = if (resp.pin == AppBindDeviceResponsePin.SETUP) {
                SignInStep.PIN_SETUP
            } else {
                SignInStep.UNLOCK
            }
            updateState {
                copy(
                    step = nextStep,
                    loading = false,
                    deviceId = resp.deviceId,
                    tpinSetupRequired = resp.tpinSetupRequired,
                    pinError = null,
                    confirmPinError = null,
                    unlockError = null,
                    biometricEnabled = tokenStore.biometricEnabled,
                    biometricHardwareAvailable = biometricHardwareAvailable(),
                )
            }
            persistStepState()
        } catch (error: AppAuthException) {
            updateState {
                copy(
                    step = SignInStep.SIGN_IN,
                    loading = false,
                    challengeId = null,
                    outcomeError = OutcomeError(
                        title = strings().bindDeviceErrorTitle,
                        message = error.message,
                        code = error.code,
                        requestId = error.requestId,
                    ),
                )
            }
            persistStepState()
            refreshCaptcha()
        }
    }

    fun submitPinSetup(pin: String, confirmPin: String) {
        val p = pin.filter(Char::isDigit)
        val c = confirmPin.filter(Char::isDigit)
        val pinErr = if (p.length != 6) strings().pinErrorLength else null
        val confirmErr = if (c.length != 6 || (pinErr == null && p != c)) strings().pinErrorMismatch else null
        if (pinErr != null || confirmErr != null) {
            updateState { copy(pinError = pinErr, confirmPinError = confirmErr) }
            return
        }
        val challengeId = mutableState.value.challengeId
        val deviceId = mutableState.value.deviceId ?: tokenStore.deviceId
        if (challengeId.isNullOrBlank() || deviceId.isNullOrBlank()) {
            goToSignInWithError(strings().sessionExpiredDefault, "missing_challenge")
            return
        }
        viewModelScope.launch {
            updateState { copy(loading = true, pinError = null, confirmPinError = null) }
            try {
                val resp = authApi.setupPin(
                    AppSetupPinRequest(
                        challengeId = challengeId,
                        deviceId = deviceId,
                        pin = p,
                    ),
                )
                session.completePinSetup(resp)
                val offerBiometric = resp.biometricOffer && biometricHardwareAvailable()
                if (offerBiometric) {
                    updateState {
                        copy(
                            step = SignInStep.BIOMETRIC_OFFER,
                            loading = false,
                            biometricHardwareAvailable = true,
                            forgotPinMode = false,
                        )
                    }
                    persistStepState()
                } else {
                    updateState {
                        copy(
                            loading = false,
                            authenticated = true,
                            forgotPinMode = false,
                        )
                    }
                    clearTransientStepState()
                }
            } catch (error: AppAuthException) {
                when (error.code) {
                    "PIN_TOO_WEAK", "APP_PIN_SAME_AS_TPIN", "TPIN_SAME_AS_PIN" -> {
                        updateState {
                            copy(
                                loading = false,
                                pinError = error.message,
                            )
                        }
                    }
                    else -> {
                        updateState {
                            copy(
                                loading = false,
                                outcomeError = OutcomeError(
                                    title = strings().pinErrorTitle,
                                    message = error.message,
                                    code = error.code,
                                    requestId = error.requestId,
                                ),
                            )
                        }
                    }
                }
            }
        }
    }

    fun registerBiometricAfterPrompt() {
        viewModelScope.launch {
            updateState { copy(loading = true) }
            try {
                session.registerBiometric()
                updateState {
                    copy(
                        loading = false,
                        biometricEnabled = true,
                        authenticated = true,
                    )
                }
                clearTransientStepState()
            } catch (error: AppAuthException) {
                updateState {
                    copy(
                        loading = false,
                        outcomeError = OutcomeError(
                            title = strings().biometricErrorTitle,
                            message = error.message,
                            code = error.code,
                            requestId = error.requestId,
                        ),
                    )
                }
            } catch (_: Exception) {
                updateState {
                    copy(
                        loading = false,
                        outcomeError = OutcomeError(
                            title = strings().biometricErrorTitle,
                            message = strings().biometricUnavailableError,
                        ),
                    )
                }
            }
        }
    }

    fun onBiometricPromptError(message: String) {
        updateState {
            copy(
                loading = false,
                outcomeError = OutcomeError(
                    title = strings().biometricErrorTitle,
                    message = message,
                ),
            )
        }
    }

    fun skipBiometricOffer() {
        Diagnostics.shared.breadcrumb("signin", "biometric offer skipped")
        updateState { copy(loading = false, authenticated = true) }
        clearTransientStepState()
    }

    fun submitUnlockPin(pin: String) {
        val digits = pin.filter(Char::isDigit)
        if (digits.length != 6) {
            updateState { copy(unlockError = strings().pinErrorLength) }
            return
        }
        viewModelScope.launch {
            updateState { copy(loading = true, unlockError = null, attemptsLeft = null) }
            try {
                session.unlockWithPin(digits)
                updateState { copy(loading = false, authenticated = true, unlockError = null) }
                clearTransientStepState()
            } catch (error: AppAuthException) {
                when {
                    error.updateRequired -> showUpdateRequired()
                    error.isSessionExpired -> goToSignInWithError(
                        if (error.isSessionReplaced) strings().sessionReplaced else error.message,
                        "unlock_pin_401",
                    )
                    error.code in UNLOCK_PIN_ERRORS -> updateState {
                        copy(
                            loading = false,
                            unlockError = error.message,
                            attemptsLeft = error.attemptsLeft,
                        )
                    }
                    else -> updateState {
                        copy(
                            loading = false,
                            outcomeError = OutcomeError(
                                title = strings().unlockErrorTitle,
                                message = error.message,
                                code = error.code,
                                requestId = error.requestId,
                            ),
                        )
                    }
                }
            }
        }
    }

    fun unlockWithBiometric(signature: Signature) {
        viewModelScope.launch {
            updateState { copy(loading = true, unlockError = null, attemptsLeft = null) }
            try {
                session.unlockWithBiometric(signature)
                updateState { copy(loading = false, authenticated = true, unlockError = null) }
                clearTransientStepState()
            } catch (error: AppAuthException) {
                if (error.updateRequired) {
                    showUpdateRequired()
                } else if (error.isSessionExpired) {
                    goToSignInWithError(
                        if (error.isSessionReplaced) strings().sessionReplaced else error.message,
                        "unlock_biometric_401",
                    )
                } else {
                    updateState {
                        copy(
                            loading = false,
                            unlockError = error.message,
                        )
                    }
                }
            } catch (_: Exception) {
                updateState {
                    copy(
                        loading = false,
                        unlockError = strings().biometricUnavailableError,
                    )
                }
            }
        }
    }

    fun startForgotPin() {
        updateState {
            copy(
                step = SignInStep.SIGN_IN,
                forgotPinMode = true,
                loading = false,
                unlockError = null,
                attemptsLeft = null,
                sessionNotice = null,
            )
        }
        persistStepState()
        refreshCaptcha()
    }

    fun startForgotPassword() {
        clearRecoveryInMemory()
        updateState {
            copy(
                step = SignInStep.FORGOT_PASSWORD_MOBILE,
                loading = false,
                captchaError = null,
                otpError = null,
                recoveryMobileError = null,
                recoverySecretError = null,
                recoveryProofError = null,
                recoveryPasswordError = null,
                attemptsLeft = null,
                sessionNotice = null,
                outcomeError = null,
            )
        }
        persistStepState()
        refreshCaptcha()
    }

    fun submitRecoveryMobile(mobile: String, captchaAnswer: String) {
        val trimmedMobile = mobile.trim()
        val trimmedCaptcha = captchaAnswer.trim()
        val mobileError = if (!MOBILE_REGEX.matches(trimmedMobile)) strings().mobileErrorInvalid else null
        val captchaError = if (trimmedCaptcha.isEmpty()) strings().captchaErrorEmpty else null

        if (mobileError != null || captchaError != null) {
            updateState {
                copy(
                    recoveryMobileError = mobileError,
                    captchaError = captchaError,
                )
            }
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
                    recoveryMobileError = null,
                    captchaError = null,
                )
            }
            try {
                val resp = authApi.recoverPassword(
                    AppRecoverPasswordRequest(
                        mobile = trimmedMobile,
                        captcha = AppRecoverPasswordRequestCaptcha(id = captchaId, answer = trimmedCaptcha),
                    ),
                )
                recoveryMobile = trimmedMobile
                recoveryId = resp.id
                recoveryResetToken = null
                updateState {
                    copy(
                        step = SignInStep.FORGOT_PASSWORD_OTP,
                        loading = false,
                        maskedMobile = "XXXXXX${trimmedMobile.takeLast(4)}",
                        resendInSeconds = resp.resendIn?.toInt(),
                        sendsLeft = resp.sendsLeft.toInt(),
                        otpError = null,
                        attemptsLeft = null,
                    )
                }
                persistStepState()
            } catch (error: AppAuthException) {
                handleRecoveryIssueError(error)
            }
        }
    }

    fun startRecoveryResend() {
        if (recoveryMobile.isNullOrBlank()) {
            restartRecoveryFlow()
            return
        }
        updateState {
            copy(
                step = SignInStep.FORGOT_PASSWORD_RESEND,
                loading = false,
                captchaError = null,
                otpError = null,
            )
        }
        persistStepState()
        refreshCaptcha()
    }

    fun backToRecoveryOtp() {
        if (recoveryId.isNullOrBlank() || recoveryMobile.isNullOrBlank()) {
            restartRecoveryFlow()
            return
        }
        updateState {
            copy(
                step = SignInStep.FORGOT_PASSWORD_OTP,
                loading = false,
                captchaError = null,
            )
        }
        persistStepState()
    }

    fun submitRecoveryResend(captchaAnswer: String) {
        val mobile = recoveryMobile
        if (mobile.isNullOrBlank()) {
            restartRecoveryFlow()
            return
        }
        val trimmedCaptcha = captchaAnswer.trim()
        if (trimmedCaptcha.isEmpty()) {
            updateState { copy(captchaError = strings().captchaErrorEmpty) }
            return
        }
        val captchaId = mutableState.value.captchaId
        if (captchaId == null) {
            refreshCaptcha()
            updateState { copy(captchaError = strings().captchaLoadFailed) }
            return
        }
        viewModelScope.launch {
            updateState { copy(loading = true, captchaError = null) }
            try {
                val resp = authApi.recoverPassword(
                    AppRecoverPasswordRequest(
                        mobile = mobile,
                        captcha = AppRecoverPasswordRequestCaptcha(id = captchaId, answer = trimmedCaptcha),
                    ),
                )
                recoveryId = resp.id
                updateState {
                    copy(
                        step = SignInStep.FORGOT_PASSWORD_OTP,
                        loading = false,
                        resendInSeconds = resp.resendIn?.toInt(),
                        sendsLeft = resp.sendsLeft.toInt(),
                        otpError = null,
                        attemptsLeft = null,
                    )
                }
                persistStepState()
            } catch (error: AppAuthException) {
                handleRecoveryIssueError(error)
            }
        }
    }

    private fun handleRecoveryIssueError(error: AppAuthException) {
        when (error.code) {
            "CAPTCHA_INVALID" -> {
                updateState { copy(loading = false, captchaError = error.message) }
                refreshCaptcha(clearError = false)
            }
            "VALIDATION_ERROR" -> {
                updateState {
                    copy(
                        loading = false,
                        recoveryMobileError = if (mutableState.value.step == SignInStep.FORGOT_PASSWORD_MOBILE) error.message else null,
                        outcomeError = if (mutableState.value.step == SignInStep.FORGOT_PASSWORD_RESEND) {
                            OutcomeError(
                                title = strings().recoveryErrorTitle,
                                message = error.message,
                                code = error.code,
                                requestId = error.requestId,
                            )
                        } else null,
                    )
                }
                refreshCaptcha()
            }
            "OTP_LIMIT_REACHED" -> {
                restartRecoveryFlow(
                    OutcomeError(
                        title = strings().recoveryErrorTitle,
                        message = error.message,
                        code = error.code,
                        requestId = error.requestId,
                    ),
                )
            }
            else -> {
                updateState {
                    copy(
                        loading = false,
                        outcomeError = OutcomeError(
                            title = strings().recoveryErrorTitle,
                            message = error.message,
                            code = error.code,
                            requestId = error.requestId,
                        ),
                    )
                }
                if (error.status != 429 && !error.code.contains("RATE", ignoreCase = true)) {
                    refreshCaptcha()
                }
            }
        }
    }

    fun submitRecoveryOtp(code: String) {
        val digits = code.filter(Char::isDigit)
        if (digits.length != 6) {
            updateState { copy(otpError = strings().otpErrorInvalidLength) }
            return
        }
        val mobile = recoveryMobile
        val id = recoveryId
        if (mobile.isNullOrBlank() || id.isNullOrBlank()) {
            restartRecoveryFlow()
            return
        }
        viewModelScope.launch {
            updateState { copy(loading = true, otpError = null, attemptsLeft = null) }
            try {
                val resp = authApi.verifyRecoveryPassword(
                    AppVerifyRecoveryPasswordRequest(
                        mobile = mobile,
                        id = id,
                        code = digits,
                    ),
                )
                recoveryResetToken = resp.resetToken
                updateState {
                    copy(
                        step = SignInStep.FORGOT_PASSWORD_RESET,
                        loading = false,
                        otpError = null,
                        attemptsLeft = null,
                        recoverySecretError = null,
                        recoveryProofError = null,
                        recoveryPasswordError = null,
                    )
                }
                persistStepState()
            } catch (error: AppAuthException) {
                when (error.code) {
                    "OTP_INVALID" -> updateState {
                        copy(
                            loading = false,
                            otpError = error.message,
                            attemptsLeft = error.attemptsLeft,
                        )
                    }
                    "OTP_EXPIRED", "OTP_LIMIT_REACHED" -> restartRecoveryFlow(
                        OutcomeError(
                            title = strings().otpErrorTitle,
                            message = error.message,
                            code = error.code,
                            requestId = error.requestId,
                        ),
                    )
                    "VALIDATION_ERROR" -> updateState {
                        copy(loading = false, otpError = error.message)
                    }
                    else -> updateState {
                        copy(
                            loading = false,
                            outcomeError = OutcomeError(
                                title = strings().otpErrorTitle,
                                message = error.message,
                                code = error.code,
                                requestId = error.requestId,
                            ),
                        )
                    }
                }
            }
        }
    }

    fun submitRecoveryReset(
        secretType: RecoverySecretType,
        secret: String,
        proofType: RecoveryProofType,
        proofValue: String,
        newPassword: String,
    ) {
        val secretDigits = secret.filter(Char::isDigit)
        val trimmedProof = proofValue.trim().let {
            if (proofType == RecoveryProofType.PAN) it.uppercase() else it
        }
        val secretError = if (secretDigits.length != 6) strings().recoverySecretErrorLength else null
        val proofError = when (proofType) {
            RecoveryProofType.PAN -> if (!PAN_REGEX.matches(trimmedProof)) strings().recoveryPanErrorInvalid else null
            RecoveryProofType.DOB -> if (!DOB_REGEX.matches(trimmedProof)) strings().recoveryDobErrorInvalid else null
        }
        val passwordError = if (!NewPasswordRule.isValid(newPassword)) strings().recoveryPasswordErrorLength else null

        if (secretError != null || proofError != null || passwordError != null) {
            updateState {
                copy(
                    recoverySecretError = secretError,
                    recoveryProofError = proofError,
                    recoveryPasswordError = passwordError,
                )
            }
            return
        }

        val token = recoveryResetToken
        if (token.isNullOrBlank()) {
            restartRecoveryFlow()
            return
        }

        viewModelScope.launch {
            updateState {
                copy(
                    loading = true,
                    recoverySecretError = null,
                    recoveryProofError = null,
                    recoveryPasswordError = null,
                    attemptsLeft = null,
                )
            }
            try {
                val proofJson = buildJsonObject {
                    put("type", if (proofType == RecoveryProofType.PAN) "pan" else "dob")
                    put("value", trimmedProof)
                }
                authApi.resetPassword(
                    AppResetPasswordRequest(
                        resetToken = token,
                        secret = AppResetPasswordRequestSecret(
                            type = if (secretType == RecoverySecretType.PIN) {
                                AppResetPasswordRequestSecretType.PIN
                            } else {
                                AppResetPasswordRequestSecretType.TPIN
                            },
                            value = secretDigits,
                        ),
                        proof = proofJson,
                        newPassword = newPassword,
                    ),
                )
                session.forgetDevice()
                onTpinSetupRequiredChanged(false)
                clearRecoveryInMemory()
                clearTransientStepState()
                updateState {
                    copy(
                        step = SignInStep.FORGOT_PASSWORD_SUCCESS,
                        loading = false,
                        authenticated = false,
                        challengeId = null,
                        maskedMobile = "",
                        deviceId = null,
                        tpinSetupRequired = false,
                        forgotPinMode = false,
                        biometricEnabled = false,
                        resendInSeconds = null,
                        sendsLeft = null,
                        recoveryMobileError = null,
                        recoverySecretError = null,
                        recoveryProofError = null,
                        recoveryPasswordError = null,
                        attemptsLeft = null,
                    )
                }
                persistStepState()
            } catch (error: AppAuthException) {
                when (error.code) {
                    "PROOF_INVALID" -> updateState {
                        copy(
                            loading = false,
                            recoveryProofError = error.message,
                            attemptsLeft = error.attemptsLeft,
                        )
                    }
                    "WEAK_PASSWORD" -> updateState {
                        copy(
                            loading = false,
                            recoveryPasswordError = error.message,
                        )
                    }
                    "OTP_EXPIRED", "OTP_LIMIT_REACHED" -> restartRecoveryFlow(
                        OutcomeError(
                            title = strings().recoveryErrorTitle,
                            message = error.message,
                            code = error.code,
                            requestId = error.requestId,
                        ),
                    )
                    else -> updateState {
                        copy(
                            loading = false,
                            outcomeError = OutcomeError(
                                title = strings().recoveryErrorTitle,
                                message = error.message,
                                code = error.code,
                                requestId = error.requestId,
                            ),
                        )
                    }
                }
            }
        }
    }

    private fun restartRecoveryFlow(outcome: OutcomeError? = null) {
        clearRecoveryInMemory()
        updateState {
            copy(
                step = SignInStep.FORGOT_PASSWORD_MOBILE,
                loading = false,
                maskedMobile = "",
                resendInSeconds = null,
                sendsLeft = null,
                otpError = null,
                recoveryMobileError = null,
                recoverySecretError = null,
                recoveryProofError = null,
                recoveryPasswordError = null,
                attemptsLeft = null,
                outcomeError = outcome,
            )
        }
        persistStepState()
        refreshCaptcha()
    }

    private fun clearRecoveryInMemory() {
        recoveryMobile = null
        recoveryId = null
        recoveryResetToken = null
    }

    fun backToSignIn() {
        clearRecoveryInMemory()
        updateState {
            copy(
                step = SignInStep.SIGN_IN,
                loading = false,
                challengeId = null,
                maskedMobile = "",
                resendInSeconds = null,
                sendsLeft = null,
                otpError = null,
                attemptsLeft = null,
                pinError = null,
                confirmPinError = null,
                recoveryMobileError = null,
                recoverySecretError = null,
                recoveryProofError = null,
                recoveryPasswordError = null,
            )
        }
        persistStepState()
        refreshCaptcha()
    }

    fun dismissOutcome() {
        updateState { copy(outcomeError = null) }
    }

    fun clearSessionNotice() {
        updateState { copy(sessionNotice = null) }
    }

    fun onSignedOutByApp(message: String?) {
        goToSignInWithError(message ?: strings().sessionExpiredDefault)
    }

    private fun goToSignInWithError(message: String, source: String? = null) {
        source?.let { Diagnostics.shared.sessionEnded(SessionEndInfo(source = "${it}_${mutableState.value.step.name.lowercase()}")) }
        updateState {
            copy(
                authenticated = false,
                step = SignInStep.SIGN_IN,
                loading = false,
                challengeId = null,
                unlockError = null,
                attemptsLeft = null,
                forgotPinMode = false,
                sessionNotice = message,
            )
        }
        persistStepState()
        refreshCaptcha()
    }

    private fun goTo(
        step: SignInStep,
        biometricEnabled: Boolean = mutableState.value.biometricEnabled,
        biometricHardwareAvailable: Boolean = mutableState.value.biometricHardwareAvailable,
    ) {
        updateState {
            copy(
                step = step,
                loading = false,
                biometricEnabled = biometricEnabled,
                biometricHardwareAvailable = biometricHardwareAvailable,
            )
        }
        persistStepState()
    }

    private fun updateState(transform: SignInUiState.() -> SignInUiState) {
        val before = mutableState.value.step
        mutableState.update(transform)
        val after = mutableState.value.step
        if (before != after) Diagnostics.shared.navigation("signin/${after.name.lowercase()}")
    }

    private fun restoreState(initialNotice: String?): SignInUiState {
        val savedStep = savedStateHandle.get<String>(KEY_STEP)?.let { name ->
            runCatching { SignInStep.valueOf(name) }.getOrNull()
        } ?: SignInStep.SPLASH
        val safeStep = when (savedStep) {
            SignInStep.BIND_DEVICE,
            SignInStep.SIM_BINDING_DISCLOSURE,
            SignInStep.SIM_BINDING_SIM_SELECT,
            SignInStep.SIM_BINDING_POLLING,
            -> SignInStep.SIGN_IN
            SignInStep.FORGOT_PASSWORD_OTP,
            SignInStep.FORGOT_PASSWORD_RESEND,
            SignInStep.FORGOT_PASSWORD_RESET,
            SignInStep.FORGOT_PASSWORD_SUCCESS,
            -> SignInStep.FORGOT_PASSWORD_MOBILE
            else -> savedStep
        }
        return SignInUiState(
            step = safeStep,
            challengeId = savedStateHandle[KEY_CHALLENGE_ID],
            maskedMobile = savedStateHandle.get<String>(KEY_MASKED_MOBILE).orEmpty(),
            deviceId = savedStateHandle[KEY_DEVICE_ID],
            tpinSetupRequired = savedStateHandle.get<Boolean>(KEY_TPIN_REQUIRED) ?: false,
            forgotPinMode = savedStateHandle.get<Boolean>(KEY_FORGOT_PIN) ?: false,
            resendInSeconds = savedStateHandle[KEY_RESEND_IN],
            sendsLeft = savedStateHandle[KEY_SENDS_LEFT],
            biometricEnabled = tokenStore.biometricEnabled,
            biometricHardwareAvailable = biometricHardwareAvailable(),
            sessionNotice = initialNotice,
        )
    }

    private fun persistStepState() {
        val s = mutableState.value
        savedStateHandle[KEY_STEP] = s.step.name
        savedStateHandle[KEY_CHALLENGE_ID] = s.challengeId
        savedStateHandle[KEY_MASKED_MOBILE] = s.maskedMobile
        savedStateHandle[KEY_DEVICE_ID] = s.deviceId
        savedStateHandle[KEY_TPIN_REQUIRED] = s.tpinSetupRequired
        savedStateHandle[KEY_FORGOT_PIN] = s.forgotPinMode
        savedStateHandle[KEY_RESEND_IN] = s.resendInSeconds
        savedStateHandle[KEY_SENDS_LEFT] = s.sendsLeft
    }

    private fun clearTransientStepState() {
        savedStateHandle.remove<String>(KEY_STEP)
        savedStateHandle.remove<String>(KEY_CHALLENGE_ID)
        savedStateHandle.remove<String>(KEY_MASKED_MOBILE)
        savedStateHandle.remove<Int>(KEY_RESEND_IN)
        savedStateHandle.remove<Int>(KEY_SENDS_LEFT)
        savedStateHandle.remove<Boolean>(KEY_FORGOT_PIN)
    }

    private companion object {
        val MOBILE_REGEX = Regex("^[6-9]\\d{9}$")
        val PAN_REGEX = Regex("^[A-Z]{5}[0-9]{4}[A-Z]$")
        val DOB_REGEX = Regex("^\\d{4}-\\d{2}-\\d{2}$")
        const val DEFAULT_RESEND_SECONDS = 30
        const val DEFAULT_SENDS_LEFT = 2

        const val KEY_STEP = "signin.step"
        const val KEY_CHALLENGE_ID = "signin.challenge_id"
        const val KEY_MASKED_MOBILE = "signin.masked_mobile"
        const val KEY_DEVICE_ID = "signin.device_id"
        const val KEY_TPIN_REQUIRED = "signin.tpin_required"
        const val KEY_FORGOT_PIN = "signin.forgot_pin"
        const val KEY_RESEND_IN = "signin.resend_in"
        const val KEY_SENDS_LEFT = "signin.sends_left"
    }
}

/** BFF codes for a wrong or locked app PIN on unlock (`bff/src/modules/app-auth/service.ts`). */
private val UNLOCK_PIN_ERRORS = setOf("APP_PIN_INVALID", "APP_PIN_LOCKED")
