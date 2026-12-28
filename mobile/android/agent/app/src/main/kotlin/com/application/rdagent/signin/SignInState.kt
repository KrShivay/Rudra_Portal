package com.application.rdagent.signin

enum class SignInStep {
    SPLASH,
    SIGN_IN,
    OTP,
    SIM_BINDING_DISCLOSURE,
    SIM_BINDING_SIM_SELECT,
    SIM_BINDING_POLLING,
    BIND_DEVICE,
    PIN_SETUP,
    BIOMETRIC_OFFER,
    UNLOCK,
    FORGOT_PASSWORD_MOBILE,
    FORGOT_PASSWORD_OTP,
    FORGOT_PASSWORD_RESEND,
    FORGOT_PASSWORD_RESET,
    FORGOT_PASSWORD_SUCCESS,
}

enum class RecoverySecretType {
    TPIN,
    PIN,
}

enum class RecoveryProofType {
    PAN,
    DOB,
}

data class OutcomeError(
    val title: String,
    val message: String,
    val code: String? = null,
    val requestId: String? = null,
)

data class SignInUiState(
    val step: SignInStep = SignInStep.SPLASH,
    /** The server refused this build; shown over [step] until the app is closed. */
    val updateRequired: Boolean = false,
    val loading: Boolean = false,
    val captchaId: String? = null,
    val captchaImage: String? = null,
    val captchaLength: Int = 5,
    val captchaExpiresInSeconds: Int = 0,
    val captchaLoading: Boolean = false,
    val challengeId: String? = null,
    val maskedMobile: String = "",
    val simBindingDestination: String? = null,
    val simBindingPayload: String? = null,
    val simSlots: List<SimSlotInfo> = emptyList(),
    val selectedSimSubscriptionId: Int? = null,
    val simBindingPermissionDenied: Boolean = false,
    val simBindingError: String? = null,
    val simBindingAttempt: Int = 0,
    val simBindingMaxAttempts: Int = 3,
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
    val recoveryMobileError: String? = null,
    val recoverySecretError: String? = null,
    val recoveryProofError: String? = null,
    val recoveryPasswordError: String? = null,
    val attemptsLeft: Long? = null,
    val sessionNotice: String? = null,
    val outcomeError: OutcomeError? = null,
    val authenticated: Boolean = false,
)
