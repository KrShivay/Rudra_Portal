package com.application.rdagent.signin

enum class SignInStep {
    SPLASH,
    SIGN_IN,
    OTP,
    SIM_BINDING_UNAVAILABLE,
    BIND_DEVICE,
    PIN_SETUP,
    BIOMETRIC_OFFER,
    UNLOCK,
}

data class OutcomeError(
    val title: String,
    val message: String,
    val code: String? = null,
    val requestId: String? = null,
)

data class SignInUiState(
    val step: SignInStep = SignInStep.SPLASH,
    val loading: Boolean = false,
    val captchaId: String? = null,
    val captchaChallenge: String? = null,
    val captchaLoading: Boolean = false,
    val challengeId: String? = null,
    val maskedMobile: String = "",
    val resendInSeconds: Int? = null,
    val sendsLeft: Int? = null,
    val deviceId: String? = null,
    val tpinSetupRequired: Boolean = false,
    val forgotPinMode: Boolean = false,
    val biometricEnabled: Boolean = false,
    val biometricHardwareAvailable: Boolean = false,
    val mobileError: String? = null,
    val passwordError: String? = null,
    val captchaError: String? = null,
    val otpError: String? = null,
    val pinError: String? = null,
    val confirmPinError: String? = null,
    val unlockError: String? = null,
    val attemptsLeft: Long? = null,
    val sessionNotice: String? = null,
    val outcomeError: OutcomeError? = null,
    val authenticated: Boolean = false,
)
