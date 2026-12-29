package com.application.rdagent

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import java.util.Locale

data class AppMessageSet(
    val appDescriptor: String,
    val brandTagline: String,
    val trustStrip: String,
    val supportContactFooter: String,
    val unlockGreetingMorning: String,
    val unlockGreetingAfternoon: String,
    val unlockGreetingEvening: String,
    val pinSetupHeroSubtitle: String,
    val otpHeroSubtitle: String,
    val splashPreparing: String,
    val signInTitle: String,
    val signInSubtitle: String,
    val signInForgotPinBanner: String,
    val mobileLabel: String,
    val mobilePlaceholder: String,
    val mobileErrorInvalid: String,
    val passwordLabel: String,
    val passwordErrorEmpty: String,
    val passwordPasteBlocked: String,
    val captchaLabel: String,
    val captchaQuestionLabel: String,
    val captchaImageAlt: String,
    val captchaRefresh: String,
    val captchaErrorEmpty: String,
    val captchaLoadFailed: String,
    val continueLabel: String,
    val signingInLabel: String,
    val invalidCredentials: String,
    val signInErrorTitle: String,
    val otpTitle: String,
    val otpSubtitlePrefix: String,
    val otpLabel: String,
    val otpHelper: String,
    val otpErrorInvalidLength: String,
    val otpVerifyLabel: String,
    val otpVerifyingLabel: String,
    val otpResendLabel: String,
    val otpNoMoreSends: String,
    val otpErrorTitle: String,
    val simBindingUnavailableTitle: String,
    val simBindingUnavailableMessage: String,
    val simBindingTitle: String,
    val simBindingDisclosureSubtitle: String,
    val simBindingDisclosureBody: String,
    val simBindingPermissionPhoneTitle: String,
    val simBindingPermissionPhoneDesc: String,
    val simBindingPermissionSmsTitle: String,
    val simBindingPermissionSmsDesc: String,
    val simBindingPermissionDeniedMessage: String,
    val simBindingGrantPermissionLabel: String,
    val simBindingOpenSettingsLabel: String,
    val simBindingSelectSimTitle: String,
    val simBindingSelectSimSubtitle: String,
    val simBindingNoSimError: String,
    val simBindingSendSmsLabel: String,
    val simBindingSendingLabel: String,
    val simBindingPollingTitle: String,
    val simBindingPollingSubtitle: String,
    val simBindingMismatchError: String,
    val simBindingExpiredError: String,
    val simBindingTimeoutError: String,
    val simBindingRetryLabel: String,
    val simBindingFallbackOtpLabel: String,
    val backLabel: String,
    val bindDeviceLoading: String,
    val bindDeviceErrorTitle: String,
    val pinSetupTitle: String,
    val pinSetupSubtitle: String,
    val pinLabel: String,
    val pinConfirmLabel: String,
    val pinWeakHint: String,
    val pinErrorLength: String,
    val pinErrorMismatch: String,
    val pinSaveLabel: String,
    val pinSavingLabel: String,
    val pinErrorTitle: String,
    val biometricOfferTitle: String,
    val biometricOfferBody: String,
    val biometricEnableLabel: String,
    val biometricSkipLabel: String,
    val biometricPromptTitle: String,
    val biometricPromptSubtitle: String,
    val biometricUnlockPromptTitle: String,
    val biometricUnlockPromptSubtitle: String,
    val biometricCancelLabel: String,
    val biometricUnavailableError: String,
    val biometricErrorTitle: String,
    val unlockTitle: String,
    val unlockSubtitle: String,
    val unlockPinLabel: String,
    val unlockLabel: String,
    val unlockingLabel: String,
    val unlockWithBiometricLabel: String,
    val forgotPinLabel: String,
    val forgotPasswordLabel: String,
    val recoveryTitle: String,
    val recoverySubtitle: String,
    val recoveryOtpSubtitle: String,
    val recoveryResendTitle: String,
    val recoveryResendSubtitle: String,
    val recoverySendNewOtpLabel: String,
    val recoveryBackToOtpLabel: String,
    val recoveryResetTitle: String,
    val recoveryResetSubtitle: String,
    val recoveryTpinLabel: String,
    val recoveryWebPinLabel: String,
    val recoveryUseWebPinLabel: String,
    val recoveryUseTpinLabel: String,
    val recoverySecretErrorLength: String,
    val recoveryPanLabel: String,
    val recoveryDobLabel: String,
    val recoveryDobPlaceholder: String,
    val recoveryPanErrorInvalid: String,
    val recoveryDobErrorInvalid: String,
    val recoveryNewPasswordLabel: String,
    val recoveryPasswordHint: String,
    val recoveryPasswordErrorLength: String,
    val recoveryResetSubmitLabel: String,
    val recoveryResettingLabel: String,
    val recoveryErrorTitle: String,
    val recoverySuccessTitle: String,
    val recoverySuccessMessage: String,
    val recoveryGoToSignInLabel: String,
    val unlockErrorTitle: String,
    val sessionExpiredDefault: String,
    val sessionReplaced: String,
    val tpinSetupNoticeTitle: String,
    val tpinSetupNoticeMessage: String,
    val tpinSetupNoticeAcknowledge: String,
    val tabHome: String,
    val tabServices: String,
    val tabReports: String,
    val tabProfile: String,
    val comingSoonTitle: String,
    val reportsComingSoon: String,
    val profileComingSoon: String,
    val homeServicesHint: String,
    val lockNowLabel: String,
    val drawerTitle: String,
    val drawerAppearanceLabel: String,
    val drawerAppearanceSystem: String,
    val drawerAppearanceLight: String,
    val drawerAppearanceDark: String,
    val drawerLanguageLabel: String,
    val drawerLanguageEn: String,
    val drawerLanguageHi: String,
    val helpline: String,
    val drawerSecurity: String,
    val drawerDevices: String,
    val drawerDownloads: String,
    val drawerRefunds: String,
    val drawerKyc: String,
    val drawerSupport: String,
    val drawerTerms: String,
    val drawerPrivacy: String,
    val drawerPermissions: String,
    val drawerRegistration: String,
    val drawerAbout: String,
    val drawerSignOut: String,
    val drawerSignOutConfirmTitle: String,
    val drawerSignOutConfirmBody: String,
    val drawerCloseLabel: String,
    val drawerCancelLabel: String,
    val aboutBody: String,
    val posterBillsRecharge: String,
    val posterMoneyTransfer: String,
    val updateRequiredTitle: String,
    val updateRequiredBody: String,
    val updateAppLabel: String,
    val updateCloseLabel: String,
    val updateStoreUnavailable: String,
    val termsTitle: String,
    val termsBody: String,
    val termsUpdatedBody: String,
    val termsReadLabel: String,
    val termsVersionLabel: String,
    val termsAcceptLabel: String,
    val termsLoading: String,
    val termsAcceptFailed: String,
    val unreadablePaymentTitle: String,
    val unreadablePaymentBody: String,
)

/**
 * EN/HI UI strings for the wrapper app (sign-in, setup, shell).
 */
object AppStrings {
    const val appDescriptor = "Agent App"
    const val brandTagline = "Payments, banking & reports in one place"
    const val trustStrip = "Encrypted session · Device-bound · 24×7 support"
    const val supportContactFooter = "Support: Mon–Sat, 9 AM – 7 PM IST"
    const val unlockGreetingMorning = "Good morning"
    const val unlockGreetingAfternoon = "Good afternoon"
    const val unlockGreetingEvening = "Good evening"
    const val pinSetupHeroSubtitle = "Quick 6-digit unlock for this device"
    const val otpHeroSubtitle = "One-time verification for this device"
    const val splashPreparing = "Starting…"
    const val signInTitle = "Sign in"
    const val signInSubtitle = "Enter your registered mobile number and password to continue."
    const val signInForgotPinBanner = "Sign in again to reset your app PIN on this device."
    const val mobileLabel = "Mobile number"
    const val mobilePlaceholder = "10-digit mobile number"
    const val mobileErrorInvalid = "Enter a valid 10-digit mobile number starting with 6–9."
    const val passwordLabel = "Password"
    const val passwordErrorEmpty = "Enter your password."
    const val passwordPasteBlocked = "Paste is off for passwords. Please type it."
    const val captchaLabel = "Captcha answer"
    const val captchaQuestionLabel = "Security code"
    const val captchaImageAlt = "Captcha image, enter the digits shown"
    const val captchaRefresh = "Refresh captcha"
    const val captchaErrorEmpty = "Enter the digits shown above."
    const val captchaLoadFailed = "Unable to load captcha. Please try again."
    const val continueLabel = "Continue"
    const val signingInLabel = "Signing in…"
    const val invalidCredentials = "Mobile number or password is incorrect"
    const val signInErrorTitle = "Sign-in failed"

    const val otpTitle = "Verify OTP"
    const val otpSubtitlePrefix = "Enter the 6-digit code sent to "
    const val otpLabel = "OTP code"
    const val otpHelper = "Enter the 6-digit SMS code."
    const val otpErrorInvalidLength = "Enter all 6 digits of the OTP."
    const val otpVerifyLabel = "Verify"
    const val otpVerifyingLabel = "Verifying…"
    const val otpResendLabel = "Resend OTP"
    const val otpNoMoreSends = "No more codes can be sent"
    const val otpErrorTitle = "Verification failed"

    const val simBindingUnavailableTitle = "SIM verification unavailable"
    const val simBindingUnavailableMessage = "SIM verification is not available in this version"
    const val simBindingTitle = "Verify your SIM"
    const val simBindingDisclosureSubtitle = "Confirm your registered mobile number on this device."
    const val simBindingDisclosureBody = "To bind this device securely, the app needs to read your SIM slot list and send one verification SMS to our server."
    const val simBindingPermissionPhoneTitle = "Phone & SIM state"
    const val simBindingPermissionPhoneDesc = "Used only to list active SIM cards on dual-SIM phones."
    const val simBindingPermissionSmsTitle = "Send verification SMS"
    const val simBindingPermissionSmsDesc = "Sends one verification SMS from your chosen SIM. The app never reads your SMS inbox."
    const val simBindingPermissionDeniedMessage = "Phone and SMS permissions are required for SIM verification. Grant permissions or use SMS OTP instead."
    const val simBindingGrantPermissionLabel = "Grant permissions"
    const val simBindingOpenSettingsLabel = "Open app settings"
    const val simBindingSelectSimTitle = "Choose SIM card"
    const val simBindingSelectSimSubtitle = "Select the SIM linked to your registered mobile number."
    const val simBindingNoSimError = "No active SIM card found on this device. Use SMS OTP instead."
    const val simBindingSendSmsLabel = "Send verification SMS"
    const val simBindingSendingLabel = "Sending SMS…"
    const val simBindingPollingTitle = "Verifying SIM"
    const val simBindingPollingSubtitle = "Waiting for verification confirmation…"
    const val simBindingMismatchError = "The SIM used does not match your registered mobile number."
    const val simBindingExpiredError = "SIM verification expired. Please try again or use SMS OTP."
    const val simBindingTimeoutError = "Verification confirmation timed out. You can retry or use SMS OTP."
    const val simBindingRetryLabel = "Retry verification"
    const val simBindingFallbackOtpLabel = "Use SMS OTP instead"
    const val backLabel = "Back"

    const val bindDeviceLoading = "Securing this device…"
    const val bindDeviceErrorTitle = "Device setup failed"

    const val pinSetupTitle = "Set app PIN"
    const val pinSetupSubtitle = "Choose a 6-digit app PIN to unlock this app quickly."
    const val pinLabel = "New app PIN"
    const val pinConfirmLabel = "Confirm app PIN"
    const val pinWeakHint = "Avoid repeated or consecutive digits such as 111111 or 123456."
    const val pinErrorLength = "Enter a 6-digit app PIN."
    const val pinErrorMismatch = "App PINs do not match."
    const val pinSaveLabel = "Save PIN"
    const val pinSavingLabel = "Saving…"
    const val pinErrorTitle = "Could not set app PIN"

    const val biometricOfferTitle = "Use fingerprint or face to unlock?"
    const val biometricOfferBody = "Unlock the app faster with your device biometrics. You can always use your app PIN instead, and change this later in Profile."
    const val biometricEnableLabel = "Turn on"
    const val biometricSkipLabel = "Not now"
    const val biometricPromptTitle = "Enable biometric unlock"
    const val biometricPromptSubtitle = "Confirm your fingerprint or face to turn on quick unlock."
    const val biometricUnlockPromptTitle = "Unlock Agent App"
    const val biometricUnlockPromptSubtitle = "Confirm your fingerprint or face to unlock."
    const val biometricCancelLabel = "Use PIN"
    const val biometricUnavailableError = "Biometric authentication is not available on this device."
    const val biometricErrorTitle = "Biometric setup failed"

    const val unlockTitle = "Unlock"
    const val unlockSubtitle = "Enter your 6-digit app PIN to continue."
    const val unlockPinLabel = "App PIN"
    const val unlockLabel = "Unlock"
    const val unlockingLabel = "Unlocking…"
    const val unlockWithBiometricLabel = "Use fingerprint"
    const val forgotPinLabel = "Forgot PIN?"
    const val forgotPasswordLabel = "Forgot password?"
    const val recoveryTitle = "Recover password"
    const val recoverySubtitle = "Enter your registered mobile number and solve the captcha to receive an OTP."
    const val recoveryOtpSubtitle = "Enter the 6-digit SMS code sent to your mobile number."
    const val recoveryResendTitle = "Send a new OTP"
    const val recoveryResendSubtitle = "Solve the captcha to receive a new verification code."
    const val recoverySendNewOtpLabel = "Send new OTP"
    const val recoveryBackToOtpLabel = "Back to OTP"
    const val recoveryResetTitle = "Set new password"
    const val recoveryResetSubtitle = "Verify your identity with your TPIN and PAN or date of birth."
    const val recoveryTpinLabel = "Transaction PIN (TPIN)"
    const val recoveryWebPinLabel = "Web PIN"
    const val recoveryUseWebPinLabel = "Use web PIN instead"
    const val recoveryUseTpinLabel = "Use TPIN instead"
    const val recoverySecretErrorLength = "Enter a 6-digit PIN."
    const val recoveryPanLabel = "PAN"
    const val recoveryDobLabel = "Date of birth"
    const val recoveryDobPlaceholder = "YYYY-MM-DD"
    const val recoveryPanErrorInvalid = "Enter a valid 10-character PAN (e.g. ABCDE1234F)."
    const val recoveryDobErrorInvalid = "Enter date of birth as YYYY-MM-DD."
    const val recoveryNewPasswordLabel = "New password"
    const val recoveryPasswordHint = "8–20 characters, at least one letter and one digit."
    const val recoveryPasswordErrorLength = "Use 8–20 characters, at least one letter and one digit."
    const val recoveryResetSubmitLabel = "Reset password"
    const val recoveryResettingLabel = "Resetting…"
    const val recoveryErrorTitle = "Password recovery failed"
    const val recoverySuccessTitle = "Password reset"
    const val recoverySuccessMessage = "Your password has been reset. Please sign in again to set a new app PIN on this device."
    const val recoveryGoToSignInLabel = "Go to sign in"
    const val unlockErrorTitle = "Could not unlock"

    const val sessionExpiredDefault = "Your session has ended. Please sign in again."
    const val sessionReplaced = "You were signed out because your account signed in on another device."
    const val tpinSetupNoticeTitle = "TPIN setup required"
    const val tpinSetupNoticeMessage = "Set your TPIN on the web portal before making payments"
    const val tpinSetupNoticeAcknowledge = "Continue browsing"

    const val tabHome = "Home"
    const val tabServices = "Services"
    const val tabReports = "Reports"
    const val tabProfile = "Profile"
    const val comingSoonTitle = "Coming soon"
    const val reportsComingSoon = "Unified reports and invoices will arrive in the next update."
    const val profileComingSoon = "Agent profile, security settings, and bound devices will arrive in the next update."
    const val homeServicesHint = "Choose a service from Services to get started."
    const val lockNowLabel = "Lock"

    val devSettingsTitle: String get() = createBackendFactory().developerPanel?.title.orEmpty()

    const val drawerTitle = "Menu"
    const val drawerAppearanceLabel = "Appearance"
    const val drawerAppearanceSystem = "System"
    const val drawerAppearanceLight = "Light"
    const val drawerAppearanceDark = "Dark"
    const val drawerLanguageLabel = "Language"
    const val drawerLanguageEn = "English"
    const val drawerLanguageHi = "हिन्दी"
    const val helpline = "Helpline: %s"
    const val drawerSecurity = "Security"
    const val drawerDevices = "Devices"
    const val drawerDownloads = "Downloads"
    const val drawerRefunds = "Refunds"
    const val drawerKyc = "KYC"
    const val drawerSupport = "Help & support"
    const val drawerTerms = "Terms & conditions"
    const val drawerPrivacy = "Privacy policy"
    const val drawerPermissions = "App permissions"
    const val drawerRegistration = "Registration"
    const val drawerAbout = "About"
    const val drawerSignOut = "Sign out"
    const val drawerSignOutConfirmTitle = "Sign out?"
    const val drawerSignOutConfirmBody = "You will need your password and OTP or app PIN to sign in again."
    const val drawerCloseLabel = "Close"
    const val drawerCancelLabel = "Cancel"
    const val aboutBody = "Native agent app for payments, banking, and reports."

    const val posterBillsRecharge = "Bills & Recharge"
    const val posterMoneyTransfer = "Money Transfer"
    const val updateRequiredTitle = "Update Rudra to continue"
    const val updateRequiredBody = "This version of the app is no longer supported. Update it from the Play Store to sign in."
    const val updateAppLabel = "Update app"
    const val updateCloseLabel = "Close"
    const val updateStoreUnavailable = "The Play Store could not be opened. Update Rudra from your app store."
    const val termsTitle = "Accept the terms of use"
    const val termsBody = "Read and accept the terms of use to continue. We record the version and the time."
    const val termsUpdatedBody = "The terms of use have changed. Read and accept the new version to continue. We record the version and the time."
    const val termsReadLabel = "Read the terms of use"
    const val termsVersionLabel = "Version"
    const val termsAcceptLabel = "I agree and continue"
    const val termsLoading = "Checking the terms of use…"
    const val termsAcceptFailed = "Your acceptance could not be recorded. Please try again."
    const val unreadablePaymentTitle = "Check your last payment"
    const val unreadablePaymentBody = "A payment saved on this phone could not be read, so it may be unconfirmed. Check Today before you pay again."

    val en = AppMessageSet(
        appDescriptor = appDescriptor,
        brandTagline = brandTagline,
        trustStrip = trustStrip,
        supportContactFooter = supportContactFooter,
        unlockGreetingMorning = unlockGreetingMorning,
        unlockGreetingAfternoon = unlockGreetingAfternoon,
        unlockGreetingEvening = unlockGreetingEvening,
        pinSetupHeroSubtitle = pinSetupHeroSubtitle,
        otpHeroSubtitle = otpHeroSubtitle,
        splashPreparing = splashPreparing,
        signInTitle = signInTitle,
        signInSubtitle = signInSubtitle,
        signInForgotPinBanner = signInForgotPinBanner,
        mobileLabel = mobileLabel,
        mobilePlaceholder = mobilePlaceholder,
        mobileErrorInvalid = mobileErrorInvalid,
        passwordLabel = passwordLabel,
        passwordErrorEmpty = passwordErrorEmpty,
        passwordPasteBlocked = passwordPasteBlocked,
        captchaLabel = captchaLabel,
        captchaQuestionLabel = captchaQuestionLabel,
        captchaImageAlt = captchaImageAlt,
        captchaRefresh = captchaRefresh,
        captchaErrorEmpty = captchaErrorEmpty,
        captchaLoadFailed = captchaLoadFailed,
        continueLabel = continueLabel,
        signingInLabel = signingInLabel,
        invalidCredentials = invalidCredentials,
        signInErrorTitle = signInErrorTitle,
        otpTitle = otpTitle,
        otpSubtitlePrefix = otpSubtitlePrefix,
        otpLabel = otpLabel,
        otpHelper = otpHelper,
        otpErrorInvalidLength = otpErrorInvalidLength,
        otpVerifyLabel = otpVerifyLabel,
        otpVerifyingLabel = otpVerifyingLabel,
        otpResendLabel = otpResendLabel,
        otpNoMoreSends = otpNoMoreSends,
        otpErrorTitle = otpErrorTitle,
        simBindingUnavailableTitle = simBindingUnavailableTitle,
        simBindingUnavailableMessage = simBindingUnavailableMessage,
        simBindingTitle = simBindingTitle,
        simBindingDisclosureSubtitle = simBindingDisclosureSubtitle,
        simBindingDisclosureBody = simBindingDisclosureBody,
        simBindingPermissionPhoneTitle = simBindingPermissionPhoneTitle,
        simBindingPermissionPhoneDesc = simBindingPermissionPhoneDesc,
        simBindingPermissionSmsTitle = simBindingPermissionSmsTitle,
        simBindingPermissionSmsDesc = simBindingPermissionSmsDesc,
        simBindingPermissionDeniedMessage = simBindingPermissionDeniedMessage,
        simBindingGrantPermissionLabel = simBindingGrantPermissionLabel,
        simBindingOpenSettingsLabel = simBindingOpenSettingsLabel,
        simBindingSelectSimTitle = simBindingSelectSimTitle,
        simBindingSelectSimSubtitle = simBindingSelectSimSubtitle,
        simBindingNoSimError = simBindingNoSimError,
        simBindingSendSmsLabel = simBindingSendSmsLabel,
        simBindingSendingLabel = simBindingSendingLabel,
        simBindingPollingTitle = simBindingPollingTitle,
        simBindingPollingSubtitle = simBindingPollingSubtitle,
        simBindingMismatchError = simBindingMismatchError,
        simBindingExpiredError = simBindingExpiredError,
        simBindingTimeoutError = simBindingTimeoutError,
        simBindingRetryLabel = simBindingRetryLabel,
        simBindingFallbackOtpLabel = simBindingFallbackOtpLabel,
        backLabel = backLabel,
        bindDeviceLoading = bindDeviceLoading,
        bindDeviceErrorTitle = bindDeviceErrorTitle,
        pinSetupTitle = pinSetupTitle,
        pinSetupSubtitle = pinSetupSubtitle,
        pinLabel = pinLabel,
        pinConfirmLabel = pinConfirmLabel,
        pinWeakHint = pinWeakHint,
        pinErrorLength = pinErrorLength,
        pinErrorMismatch = pinErrorMismatch,
        pinSaveLabel = pinSaveLabel,
        pinSavingLabel = pinSavingLabel,
        pinErrorTitle = pinErrorTitle,
        biometricOfferTitle = biometricOfferTitle,
        biometricOfferBody = biometricOfferBody,
        biometricEnableLabel = biometricEnableLabel,
        biometricSkipLabel = biometricSkipLabel,
        biometricPromptTitle = biometricPromptTitle,
        biometricPromptSubtitle = biometricPromptSubtitle,
        biometricUnlockPromptTitle = biometricUnlockPromptTitle,
        biometricUnlockPromptSubtitle = biometricUnlockPromptSubtitle,
        biometricCancelLabel = biometricCancelLabel,
        biometricUnavailableError = biometricUnavailableError,
        biometricErrorTitle = biometricErrorTitle,
        unlockTitle = unlockTitle,
        unlockSubtitle = unlockSubtitle,
        unlockPinLabel = unlockPinLabel,
        unlockLabel = unlockLabel,
        unlockingLabel = unlockingLabel,
        unlockWithBiometricLabel = unlockWithBiometricLabel,
        forgotPinLabel = forgotPinLabel,
        forgotPasswordLabel = forgotPasswordLabel,
        recoveryTitle = recoveryTitle,
        recoverySubtitle = recoverySubtitle,
        recoveryOtpSubtitle = recoveryOtpSubtitle,
        recoveryResendTitle = recoveryResendTitle,
        recoveryResendSubtitle = recoveryResendSubtitle,
        recoverySendNewOtpLabel = recoverySendNewOtpLabel,
        recoveryBackToOtpLabel = recoveryBackToOtpLabel,
        recoveryResetTitle = recoveryResetTitle,
        recoveryResetSubtitle = recoveryResetSubtitle,
        recoveryTpinLabel = recoveryTpinLabel,
        recoveryWebPinLabel = recoveryWebPinLabel,
        recoveryUseWebPinLabel = recoveryUseWebPinLabel,
        recoveryUseTpinLabel = recoveryUseTpinLabel,
        recoverySecretErrorLength = recoverySecretErrorLength,
        recoveryPanLabel = recoveryPanLabel,
        recoveryDobLabel = recoveryDobLabel,
        recoveryDobPlaceholder = recoveryDobPlaceholder,
        recoveryPanErrorInvalid = recoveryPanErrorInvalid,
        recoveryDobErrorInvalid = recoveryDobErrorInvalid,
        recoveryNewPasswordLabel = recoveryNewPasswordLabel,
        recoveryPasswordHint = recoveryPasswordHint,
        recoveryPasswordErrorLength = recoveryPasswordErrorLength,
        recoveryResetSubmitLabel = recoveryResetSubmitLabel,
        recoveryResettingLabel = recoveryResettingLabel,
        recoveryErrorTitle = recoveryErrorTitle,
        recoverySuccessTitle = recoverySuccessTitle,
        recoverySuccessMessage = recoverySuccessMessage,
        recoveryGoToSignInLabel = recoveryGoToSignInLabel,
        unlockErrorTitle = unlockErrorTitle,
        sessionExpiredDefault = sessionExpiredDefault,
        sessionReplaced = sessionReplaced,
        tpinSetupNoticeTitle = tpinSetupNoticeTitle,
        tpinSetupNoticeMessage = tpinSetupNoticeMessage,
        tpinSetupNoticeAcknowledge = tpinSetupNoticeAcknowledge,
        tabHome = tabHome,
        tabServices = tabServices,
        tabReports = tabReports,
        tabProfile = tabProfile,
        comingSoonTitle = comingSoonTitle,
        reportsComingSoon = reportsComingSoon,
        profileComingSoon = profileComingSoon,
        homeServicesHint = homeServicesHint,
        lockNowLabel = lockNowLabel,
        drawerTitle = drawerTitle,
        drawerAppearanceLabel = drawerAppearanceLabel,
        drawerAppearanceSystem = drawerAppearanceSystem,
        drawerAppearanceLight = drawerAppearanceLight,
        drawerAppearanceDark = drawerAppearanceDark,
        drawerLanguageLabel = drawerLanguageLabel,
        drawerLanguageEn = drawerLanguageEn,
        drawerLanguageHi = drawerLanguageHi,
        helpline = helpline,
        drawerSecurity = drawerSecurity,
        drawerDevices = drawerDevices,
        drawerDownloads = drawerDownloads,
        drawerRefunds = drawerRefunds,
        drawerKyc = drawerKyc,
        drawerSupport = drawerSupport,
        drawerTerms = drawerTerms,
        drawerPrivacy = drawerPrivacy,
        drawerPermissions = drawerPermissions,
        drawerRegistration = drawerRegistration,
        drawerAbout = drawerAbout,
        drawerSignOut = drawerSignOut,
        drawerSignOutConfirmTitle = drawerSignOutConfirmTitle,
        drawerSignOutConfirmBody = drawerSignOutConfirmBody,
        drawerCloseLabel = drawerCloseLabel,
        drawerCancelLabel = drawerCancelLabel,
        aboutBody = aboutBody,
        posterBillsRecharge = posterBillsRecharge,
        posterMoneyTransfer = posterMoneyTransfer,
        updateRequiredTitle = updateRequiredTitle,
        updateRequiredBody = updateRequiredBody,
        updateAppLabel = updateAppLabel,
        updateCloseLabel = updateCloseLabel,
        updateStoreUnavailable = updateStoreUnavailable,
        termsTitle = termsTitle,
        termsBody = termsBody,
        termsUpdatedBody = termsUpdatedBody,
        termsReadLabel = termsReadLabel,
        termsVersionLabel = termsVersionLabel,
        termsAcceptLabel = termsAcceptLabel,
        termsLoading = termsLoading,
        termsAcceptFailed = termsAcceptFailed,
        unreadablePaymentTitle = unreadablePaymentTitle,
        unreadablePaymentBody = unreadablePaymentBody,
    )

    val hi = AppMessageSet(
        appDescriptor = "एजेंट ऐप",
        brandTagline = "भुगतान, बैंकिंग और रिपोर्ट एक ही स्थान पर",
        trustStrip = "एन्क्रिप्टेड सत्र · डिवाइस-बाउंड · 24×7 सहायता",
        supportContactFooter = "सहायता: सोम–शनि, सुबह 9 – शाम 7 IST",
        unlockGreetingMorning = "सुप्रभात",
        unlockGreetingAfternoon = "नमस्कार",
        unlockGreetingEvening = "शुभ संध्या",
        pinSetupHeroSubtitle = "इस डिवाइस के लिए त्वरित 6-अंकीय अनलॉक",
        otpHeroSubtitle = "इस डिवाइस के लिए एक-बार सत्यापन",
        splashPreparing = "शुरू हो रहा है…",
        signInTitle = "साइन इन करें",
        signInSubtitle = "जारी रखने के लिए अपना पंजीकृत मोबाइल नंबर और पासवर्ड दर्ज करें।",
        signInForgotPinBanner = "इस डिवाइस पर अपना ऐप PIN रीसेट करने के लिए फिर से साइन इन करें।",
        mobileLabel = "मोबाइल नंबर",
        mobilePlaceholder = "10 अंकों का मोबाइल नंबर",
        mobileErrorInvalid = "6–9 से शुरू होने वाला मान्य 10 अंकों का मोबाइल नंबर दर्ज करें।",
        passwordLabel = "पासवर्ड",
        passwordErrorEmpty = "अपना पासवर्ड दर्ज करें।",
        passwordPasteBlocked = "पासवर्ड पेस्ट नहीं किया जा सकता। कृपया टाइप करें।",
        captchaLabel = "कैप्चा उत्तर",
        captchaQuestionLabel = "सुरक्षा कोड",
        captchaImageAlt = "कैप्चा छवि, दिखाए गए अंक दर्ज करें",
        captchaRefresh = "कैप्चा रीफ़्रेश करें",
        captchaErrorEmpty = "ऊपर दिखाए गए अंक दर्ज करें।",
        captchaLoadFailed = "कैप्चा लोड नहीं हो सका। कृपया पुनः प्रयास करें।",
        continueLabel = "आगे बढ़ें",
        signingInLabel = "साइन इन हो रहा है…",
        invalidCredentials = "मोबाइल नंबर या पासवर्ड गलत है",
        signInErrorTitle = "साइन इन विफल",
        otpTitle = "OTP सत्यापित करें",
        otpSubtitlePrefix = "भेजा गया 6-अंकीय कोड दर्ज करें: ",
        otpLabel = "OTP कोड",
        otpHelper = "6 अंकों का SMS कोड दर्ज करें।",
        otpErrorInvalidLength = "OTP के सभी 6 अंक दर्ज करें।",
        otpVerifyLabel = "सत्यापित करें",
        otpVerifyingLabel = "सत्यापित हो रहा है…",
        otpResendLabel = "OTP पुनः भेजें",
        otpNoMoreSends = "अब और कोड नहीं भेजे जा सकते",
        otpErrorTitle = "सत्यापन विफल",
        simBindingUnavailableTitle = "SIM सत्यापन उपलब्ध नहीं",
        simBindingUnavailableMessage = "इस संस्करण में SIM सत्यापन उपलब्ध नहीं है",
        simBindingTitle = "अपना SIM सत्यापित करें",
        simBindingDisclosureSubtitle = "इस डिवाइस पर अपना पंजीकृत मोबाइल नंबर पुष्टि करें।",
        simBindingDisclosureBody = "इस डिवाइस को सुरक्षित रूप से जोड़ने के लिए, ऐप को आपके SIM स्लॉट की सूची पढ़ने और हमारे सर्वर पर एक सत्यापन SMS भेजने की आवश्यकता है।",
        simBindingPermissionPhoneTitle = "फ़ोन और SIM स्थिति",
        simBindingPermissionPhoneDesc = "केवल डुअल-SIM फ़ोन पर सक्रिय SIM कार्ड दिखाने के लिए उपयोग किया जाता है।",
        simBindingPermissionSmsTitle = "सत्यापन SMS भेजें",
        simBindingPermissionSmsDesc = "आपके चुने हुए SIM से एक सत्यापन SMS भेजता है। ऐप कभी आपका SMS इनबॉक्स नहीं पढ़ता।",
        simBindingPermissionDeniedMessage = "SIM सत्यापन के लिए फ़ोन और SMS अनुमतियाँ आवश्यक हैं। अनुमतियाँ दें या SMS OTP उपयोग करें।",
        simBindingGrantPermissionLabel = "अनुमतियाँ दें",
        simBindingOpenSettingsLabel = "ऐप सेटिंग्स खोलें",
        simBindingSelectSimTitle = "SIM कार्ड चुनें",
        simBindingSelectSimSubtitle = "अपने पंजीकृत मोबाइल नंबर से जुड़ा SIM चुनें।",
        simBindingNoSimError = "इस डिवाइस पर कोई सक्रिय SIM कार्ड नहीं मिला। इसके बजाय SMS OTP उपयोग करें।",
        simBindingSendSmsLabel = "सत्यापन SMS भेजें",
        simBindingSendingLabel = "SMS भेजा जा रहा है…",
        simBindingPollingTitle = "SIM सत्यापित हो रहा है",
        simBindingPollingSubtitle = "सत्यापन पुष्टि की प्रतीक्षा है…",
        simBindingMismatchError = "उपयोग किया गया SIM आपके पंजीकृत मोबाइल नंबर से मेल नहीं खाता।",
        simBindingExpiredError = "SIM सत्यापन की समय-सीमा समाप्त हो गई। कृपया पुनः प्रयास करें या SMS OTP उपयोग करें।",
        simBindingTimeoutError = "सत्यापन पुष्टि का समय समाप्त हो गया। आप पुनः प्रयास कर सकते हैं या SMS OTP उपयोग करें।",
        simBindingRetryLabel = "पुनः प्रयास करें",
        simBindingFallbackOtpLabel = "इसके बजाय SMS OTP उपयोग करें",
        backLabel = "वापस",
        bindDeviceLoading = "यह डिवाइस सुरक्षित हो रहा है…",
        bindDeviceErrorTitle = "डिवाइस सेटअप विफल",
        pinSetupTitle = "ऐप PIN सेट करें",
        pinSetupSubtitle = "इस ऐप को जल्दी अनलॉक करने के लिए 6 अंकों का ऐप PIN चुनें।",
        pinLabel = "नया ऐप PIN",
        pinConfirmLabel = "ऐप PIN की पुष्टि करें",
        pinWeakHint = "111111 या 123456 जैसे दोहराए या क्रमिक अंकों से बचें।",
        pinErrorLength = "6 अंकों का ऐप PIN दर्ज करें।",
        pinErrorMismatch = "ऐप PIN मेल नहीं खाते।",
        pinSaveLabel = "PIN सहेजें",
        pinSavingLabel = "सहेजा जा रहा है…",
        pinErrorTitle = "ऐप PIN सेट नहीं हो सका",
        biometricOfferTitle = "अनलॉक के लिए फिंगरप्रिंट या चेहरा उपयोग करें?",
        biometricOfferBody = "अपने डिवाइस बायोमेट्रिक्स से ऐप को तेज़ी से अनलॉक करें। आप हमेशा अपने ऐप PIN का उपयोग कर सकते हैं और इसे बाद में प्रोफ़ाइल में बदल सकते हैं।",
        biometricEnableLabel = "चालू करें",
        biometricSkipLabel = "अभी नहीं",
        biometricPromptTitle = "बायोमेट्रिक अनलॉक सक्षम करें",
        biometricPromptSubtitle = "त्वरित अनलॉक चालू करने के लिए अपना फिंगरप्रिंट या चेहरा सत्यापित करें।",
        biometricUnlockPromptTitle = "एजेंट ऐप अनलॉक करें",
        biometricUnlockPromptSubtitle = "अनलॉक करने के लिए अपना फिंगरप्रिंट या चेहरा सत्यापित करें।",
        biometricCancelLabel = "PIN उपयोग करें",
        biometricUnavailableError = "इस डिवाइस पर बायोमेट्रिक प्रमाणीकरण उपलब्ध नहीं है।",
        biometricErrorTitle = "बायोमेट्रिक सेटअप विफल",
        unlockTitle = "अनलॉक करें",
        unlockSubtitle = "जारी रखने के लिए अपना 6 अंकों का ऐप PIN दर्ज करें।",
        unlockPinLabel = "ऐप PIN",
        unlockLabel = "अनलॉक करें",
        unlockingLabel = "अनलॉक हो रहा है…",
        unlockWithBiometricLabel = "फिंगरप्रिंट उपयोग करें",
        forgotPinLabel = "PIN भूल गए?",
        forgotPasswordLabel = "पासवर्ड भूल गए?",
        recoveryTitle = "पासवर्ड रीसेट करें",
        recoverySubtitle = "OTP पाने के लिए अपना पंजीकृत मोबाइल नंबर दर्ज करें और कैप्चा हल करें।",
        recoveryOtpSubtitle = "अपने मोबाइल नंबर पर भेजा गया 6 अंकों का SMS कोड दर्ज करें।",
        recoveryResendTitle = "नया OTP भेजें",
        recoveryResendSubtitle = "नया सत्यापन कोड पाने के लिए कैप्चा हल करें।",
        recoverySendNewOtpLabel = "नया OTP भेजें",
        recoveryBackToOtpLabel = "OTP पर वापस जाएँ",
        recoveryResetTitle = "नया पासवर्ड सेट करें",
        recoveryResetSubtitle = "अपनी पहचान सत्यापित करने के लिए TPIN और पैन या जन्म तिथि दर्ज करें।",
        recoveryTpinLabel = "लेन-देन PIN (TPIN)",
        recoveryWebPinLabel = "वेब PIN",
        recoveryUseWebPinLabel = "वेब PIN उपयोग करें",
        recoveryUseTpinLabel = "TPIN उपयोग करें",
        recoverySecretErrorLength = "6 अंकों का PIN दर्ज करें।",
        recoveryPanLabel = "पैन",
        recoveryDobLabel = "जन्म तिथि",
        recoveryDobPlaceholder = "YYYY-MM-DD",
        recoveryPanErrorInvalid = "मान्य 10-अक्षर का पैन दर्ज करें (जैसे ABCDE1234F)।",
        recoveryDobErrorInvalid = "जन्म तिथि YYYY-MM-DD के रूप में दर्ज करें।",
        recoveryNewPasswordLabel = "नया पासवर्ड",
        recoveryPasswordHint = "8–20 अक्षर, जिनमें कम से कम एक अंग्रेज़ी अक्षर और एक अंक हो।",
        recoveryPasswordErrorLength = "8–20 अक्षर रखें, जिनमें कम से कम एक अंग्रेज़ी अक्षर और एक अंक हो।",
        recoveryResetSubmitLabel = "पासवर्ड रीसेट करें",
        recoveryResettingLabel = "रीसेट हो रहा है…",
        recoveryErrorTitle = "पासवर्ड रीसेट विफल",
        recoverySuccessTitle = "पासवर्ड रीसेट हो गया",
        recoverySuccessMessage = "आपका पासवर्ड रीसेट हो गया है। इस डिवाइस पर नया ऐप PIN सेट करने के लिए कृपया फिर से साइन इन करें।",
        recoveryGoToSignInLabel = "साइन इन पर जाएँ",
        unlockErrorTitle = "अनलॉक नहीं हो सका",
        sessionExpiredDefault = "आपका सत्र समाप्त हो गया है। कृपया पुनः साइन इन करें।",
        sessionReplaced = "आपका खाता किसी अन्य डिवाइस पर साइन इन होने के कारण आपको साइन आउट कर दिया गया है।",
        tpinSetupNoticeTitle = "TPIN सेटअप आवश्यक है",
        tpinSetupNoticeMessage = "भुगतान करने से पहले वेब पोर्टल पर अपना TPIN सेट करें",
        tpinSetupNoticeAcknowledge = "ब्राउज़ करना जारी रखें",
        tabHome = "होम",
        tabServices = "सेवाएँ",
        tabReports = "रिपोर्ट",
        tabProfile = "प्रोफ़ाइल",
        comingSoonTitle = "जल्द आ रहा है",
        reportsComingSoon = "एकीकृत रिपोर्ट और इनवॉइस अगले अपडेट में आएँगे।",
        profileComingSoon = "एजेंट प्रोफ़ाइल, सुरक्षा सेटिंग्स और लिंक किए गए डिवाइस अगले अपडेट में आएँगे।",
        homeServicesHint = "शुरू करने के लिए सेवाओं में से कोई सेवा चुनें।",
        lockNowLabel = "लॉक करें",
        drawerTitle = "मेनू",
        drawerAppearanceLabel = "थीम",
        drawerAppearanceSystem = "सिस्टम",
        drawerAppearanceLight = "लाइट",
        drawerAppearanceDark = "डार्क",
        drawerLanguageLabel = "भाषा",
        drawerLanguageEn = "English",
        drawerLanguageHi = "हिन्दी",
        helpline = "हेल्पलाइन: %s",
        drawerSecurity = "सुरक्षा",
        drawerDevices = "डिवाइस",
        drawerDownloads = "डाउनलोड",
        drawerRefunds = "रिफंड",
        drawerKyc = "KYC",
        drawerSupport = "सहायता और समर्थन",
        drawerTerms = "नियम एवं शर्तें",
        drawerPrivacy = "गोपनीयता नीति",
        drawerPermissions = "ऐप अनुमतियाँ",
        drawerRegistration = "पंजीकरण",
        drawerAbout = "ऐप के बारे में",
        drawerSignOut = "साइन आउट",
        drawerSignOutConfirmTitle = "साइन आउट करें?",
        drawerSignOutConfirmBody = "दोबारा साइन इन करने के लिए आपको पासवर्ड और OTP या ऐप PIN की आवश्यकता होगी।",
        drawerCloseLabel = "बंद करें",
        drawerCancelLabel = "रद्द करें",
        aboutBody = "भुगतान, बैंकिंग और रिपोर्ट के लिए नेटिव एजेंट ऐप।",
        posterBillsRecharge = "बिल और रिचार्ज",
        posterMoneyTransfer = "मनी ट्रांसफर",
        updateRequiredTitle = "जारी रखने के लिए Rudra अपडेट करें",
        updateRequiredBody = "ऐप का यह वर्शन अब समर्थित नहीं है। साइन इन करने के लिए इसे Play Store से अपडेट करें।",
        updateAppLabel = "ऐप अपडेट करें",
        updateCloseLabel = "बंद करें",
        updateStoreUnavailable = "Play Store नहीं खुल सका। अपने ऐप स्टोर से Rudra अपडेट करें।",
        termsTitle = "उपयोग की शर्तें स्वीकार करें",
        termsBody = "आगे बढ़ने के लिए उपयोग की शर्तें पढ़ें और स्वीकार करें। हम संस्करण और समय दर्ज करते हैं।",
        termsUpdatedBody = "उपयोग की शर्तें बदल गई हैं। आगे बढ़ने के लिए नया संस्करण पढ़ें और स्वीकार करें। हम संस्करण और समय दर्ज करते हैं।",
        termsReadLabel = "उपयोग की शर्तें पढ़ें",
        termsVersionLabel = "संस्करण",
        termsAcceptLabel = "मैं सहमत हूँ, आगे बढ़ें",
        termsLoading = "उपयोग की शर्तें जाँची जा रही हैं…",
        termsAcceptFailed = "आपकी स्वीकृति दर्ज नहीं हो सकी। कृपया फिर कोशिश करें।",
        unreadablePaymentTitle = "अपना पिछला भुगतान जाँचें",
        unreadablePaymentBody = "इस फ़ोन पर सहेजा गया एक भुगतान पढ़ा नहीं जा सका, इसलिए हो सकता है कि उसकी पुष्टि न हुई हो। दोबारा भुगतान करने से पहले आज की सूची जाँचें।",
    )

    fun forLang(lang: String): AppMessageSet =
        if (lang.equals("hi", ignoreCase = true)) hi else en

    fun forLocale(locale: Locale = Locale.getDefault()): AppMessageSet =
        if (locale.language.equals("hi", ignoreCase = true)) hi else en

    fun attemptsLeftText(attemptsLeft: Long, lang: String = "en"): String =
        if (lang.equals("hi", ignoreCase = true)) {
            "$attemptsLeft प्रयास शेष।"
        } else {
            "$attemptsLeft ${if (attemptsLeft == 1L) "attempt" else "attempts"} left."
        }
}

@Composable
fun rememberAppStrings(): AppMessageSet {
    val config = LocalConfiguration.current
    val locale = config.locales[0] ?: Locale.getDefault()
    return AppStrings.forLocale(locale)
}
