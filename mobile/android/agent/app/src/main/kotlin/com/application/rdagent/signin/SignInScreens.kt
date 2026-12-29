package com.application.rdagent.signin

import android.Manifest
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.Settings
import android.util.Base64
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import com.application.rdagent.common.legal.LegalDocument
import com.application.rdagent.common.legal.LegalDocumentScreen
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.application.rdagent.AgentGreetingBadge
import com.application.rdagent.AgentSplashScreen
import com.application.rdagent.AppStrings
import com.application.rdagent.rememberAppStrings
import com.application.rdagent.AuthTrustFooter
import com.application.rdagent.BrandLogo
import com.application.rdagent.DeveloperPanel
import com.application.rdagent.PreAuthHeroHeader
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.dashboard.PosterCarousel
import com.application.rdagent.dashboard.PosterItem
import com.application.rdagent.dashboard.R as DashboardR
import com.application.rdagent.istTimeGreeting
import dev.rd.kit.ui.brand.KitLoadingScreen
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDigitInput
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitMaskedTextField
import dev.rd.kit.ui.components.KitRadioGroup
import dev.rd.kit.ui.components.KitResendTimer
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun SignInFlowScreen(
    state: SignInUiState,
    appVersionLabel: String,
    onSubmitLogin: (mobile: String, password: String, captcha: String) -> Unit,
    onRefreshCaptcha: () -> Unit,
    onSubmitOtp: (String) -> Unit,
    onResendOtp: () -> Unit,
    onBackToSignIn: () -> Unit,
    onSubmitPinSetup: (pin: String, confirmPin: String) -> Unit,
    onEnableBiometric: () -> Unit,
    onSkipBiometric: () -> Unit,
    onSubmitUnlockPin: (String) -> Unit,
    onUnlockWithBiometric: () -> Unit,
    onForgotPin: () -> Unit,
    onDismissOutcome: () -> Unit,
    onForgotPassword: () -> Unit = {},
    simBindingHasPermissions: (Context) -> Boolean = { false },
    onSimBindingPermissionsResult: (Context, Boolean) -> Unit = { _, _ -> },
    onSelectSim: (Int) -> Unit = {},
    onSendSimBindingSms: (Context) -> Unit = {},
    onRetrySimBindingPolling: () -> Unit = {},
    onFallbackToSmsOtp: () -> Unit = {},
    onSubmitRecoveryMobile: (mobile: String, captcha: String) -> Unit = { _, _ -> },
    onSubmitRecoveryOtp: (String) -> Unit = {},
    onStartRecoveryResend: () -> Unit = {},
    onSubmitRecoveryResend: (captcha: String) -> Unit = {},
    onBackToRecoveryOtp: () -> Unit = {},
    onSubmitRecoveryReset: (
        secretType: RecoverySecretType,
        secret: String,
        proofType: RecoveryProofType,
        proofValue: String,
        newPassword: String,
    ) -> Unit = { _, _, _, _, _ -> },
    developerPanel: DeveloperPanel? = null,
    logoUrl: String? = null,
    agentCode: String? = null,
    onCloseApp: () -> Unit = {},
) {
    val strings = rememberAppStrings()
    var showDevSettings by remember { mutableStateOf(false) }
    if (state.updateRequired) {
        UpdateRequiredScreen(onClose = onCloseApp)
        return
    }

    // Legal pages must be readable before sign-in (Play policy).
    var legalDocument by remember { mutableStateOf<LegalDocument?>(null) }

    val openLegal = legalDocument
    if (openLegal != null) {
        BackHandler { legalDocument = null }
        LegalDocumentScreen(
            document = openLegal,
            onBack = { legalDocument = null },
            onOpenDocument = { legalDocument = it },
        )
        return
    }

    when (state.step) {
        SignInStep.SPLASH -> AgentSplashScreen(descriptor = strings.appDescriptor, logoUrl = logoUrl)
        SignInStep.SIGN_IN -> SignInFormScreen(
            state = state,
            developerPanel = developerPanel,
            logoUrl = logoUrl,
            appVersionLabel = appVersionLabel,
            onOpenDevSettings = { showDevSettings = true },
            onOpenLegal = { legalDocument = it },
            onRefreshCaptcha = onRefreshCaptcha,
            onSubmit = onSubmitLogin,
            onForgotPassword = onForgotPassword,
        )
        SignInStep.OTP -> OtpVerifyScreen(
            state = state,
            logoUrl = logoUrl,
            appVersionLabel = appVersionLabel,
            onSubmit = onSubmitOtp,
            onResend = onResendOtp,
            onBack = onBackToSignIn,
        )
        SignInStep.SIM_BINDING_DISCLOSURE -> SimBindingDisclosureScreen(
            state = state,
            logoUrl = logoUrl,
            appVersionLabel = appVersionLabel,
            hasPermissions = simBindingHasPermissions,
            onPermissionsResult = onSimBindingPermissionsResult,
            onFallbackToSmsOtp = onFallbackToSmsOtp,
            onBack = onBackToSignIn,
        )
        SignInStep.SIM_BINDING_SIM_SELECT -> SimBindingSimSelectScreen(
            state = state,
            logoUrl = logoUrl,
            appVersionLabel = appVersionLabel,
            onSelectSim = onSelectSim,
            onSendSms = onSendSimBindingSms,
            onFallbackToSmsOtp = onFallbackToSmsOtp,
            onBack = onBackToSignIn,
        )
        SignInStep.SIM_BINDING_POLLING -> SimBindingPollingScreen(
            state = state,
            logoUrl = logoUrl,
            appVersionLabel = appVersionLabel,
            onRetry = onRetrySimBindingPolling,
            onFallbackToSmsOtp = onFallbackToSmsOtp,
            onBack = onBackToSignIn,
        )
        SignInStep.BIND_DEVICE -> KitLoadingScreen(label = strings.bindDeviceLoading)
        SignInStep.PIN_SETUP -> PinSetupScreen(
            state = state,
            logoUrl = logoUrl,
            appVersionLabel = appVersionLabel,
            onSubmit = onSubmitPinSetup,
            onBack = onBackToSignIn,
        )
        SignInStep.BIOMETRIC_OFFER -> BiometricOfferScreen(
            loading = state.loading,
            logoUrl = logoUrl,
            appVersionLabel = appVersionLabel,
            onEnable = onEnableBiometric,
            onSkip = onSkipBiometric,
        )
        SignInStep.UNLOCK -> UnlockScreen(
            state = state,
            logoUrl = logoUrl,
            appVersionLabel = appVersionLabel,
            agentCode = agentCode,
            onSubmitPin = onSubmitUnlockPin,
            onUseBiometric = onUnlockWithBiometric,
            onForgotPin = onForgotPin,
        )
        SignInStep.FORGOT_PASSWORD_MOBILE -> RecoveryMobileScreen(
            state = state,
            logoUrl = logoUrl,
            appVersionLabel = appVersionLabel,
            onRefreshCaptcha = onRefreshCaptcha,
            onSubmit = onSubmitRecoveryMobile,
            onBack = onBackToSignIn,
        )
        SignInStep.FORGOT_PASSWORD_OTP -> OtpVerifyScreen(
            state = state,
            logoUrl = logoUrl,
            appVersionLabel = appVersionLabel,
            onSubmit = onSubmitRecoveryOtp,
            onResend = onStartRecoveryResend,
            onBack = onBackToSignIn,
            screenTag = "recovery-otp-screen",
            inputTag = "recovery-otp-input",
            submitTag = "recovery-otp-submit",
        )
        SignInStep.FORGOT_PASSWORD_RESEND -> RecoveryResendScreen(
            state = state,
            logoUrl = logoUrl,
            appVersionLabel = appVersionLabel,
            onRefreshCaptcha = onRefreshCaptcha,
            onSubmit = onSubmitRecoveryResend,
            onBackToOtp = onBackToRecoveryOtp,
        )
        SignInStep.FORGOT_PASSWORD_RESET -> RecoveryResetScreen(
            state = state,
            logoUrl = logoUrl,
            appVersionLabel = appVersionLabel,
            onSubmit = onSubmitRecoveryReset,
            onBack = onBackToSignIn,
        )
        SignInStep.FORGOT_PASSWORD_SUCCESS -> RecoverySuccessScreen(
            logoUrl = logoUrl,
            appVersionLabel = appVersionLabel,
            onGoToSignIn = onBackToSignIn,
        )
    }

    val outcome = state.outcomeError
    if (outcome != null) {
        AgentOutcomeDialog(
            status = ReceiptStatus.FAILED,
            title = outcome.title,
            message = outcome.message,
            onClose = onDismissOutcome,
            support = SupportDetails(
                requestId = outcome.requestId,
                appVersionLabel = appVersionLabel,
            ),
        )
    }

    if (showDevSettings && developerPanel != null) {
        developerPanel.Content(onDismiss = { showDevSettings = false })
    }
}

@Composable
private fun SignInFormScreen(
    state: SignInUiState,
    developerPanel: DeveloperPanel?,
    logoUrl: String?,
    appVersionLabel: String,
    onOpenDevSettings: () -> Unit,
    onOpenLegal: (LegalDocument) -> Unit,
    onRefreshCaptcha: () -> Unit,
    onSubmit: (mobile: String, password: String, captcha: String) -> Unit,
    onForgotPassword: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberAppStrings()
    val spacing = KitTheme.spacing
    // Credentials always start empty and are never saved in rememberSaveable.
    var mobile by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var captcha by remember { mutableStateOf("") }
    val formFocus = rememberKitFormFocusState("mobile", "password", "captcha")
    val fieldErrors = remember(state.mobileError, state.passwordError, state.captchaError) {
        mapOf(
            "mobile" to state.mobileError,
            "password" to state.passwordError,
            "captcha" to state.captchaError,
        )
    }
    KitScrollToFirstErrorEffect(errors = fieldErrors, formState = formFocus)

    LaunchedEffect(state.captchaId) {
        captcha = ""
    }
    LaunchedEffect(state.captchaId, state.captchaExpiresInSeconds) {
        if (state.captchaId != null && state.captchaExpiresInSeconds > 0) {
            delay((state.captchaExpiresInSeconds - 5).coerceAtLeast(1) * 1000L)
            onRefreshCaptcha()
        }
    }

    SignInLocationPrompt()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .imePadding()
            .navigationBarsPadding(),
    ) {
        PreAuthHeroHeader(
            title = strings.signInTitle,
            subtitle = strings.signInSubtitle,
            logoUrl = logoUrl,
            markWrapper = { content ->
                if (developerPanel != null) {
                    developerPanel.Trigger(onOpenDevSettings, content)
                } else {
                    content()
                }
            },
            trailingBadge = developerPanel?.badge,
        )

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            if (state.forgotPinMode) {
                KitAlertBanner(
                    severity = KitAlertSeverity.Info,
                    message = strings.signInForgotPinBanner,
                )
            }
            if (!state.sessionNotice.isNullOrBlank()) {
                KitAlertBanner(
                    severity = KitAlertSeverity.Warning,
                    message = state.sessionNotice,
                )
            }

            KitCard(modifier = Modifier.fillMaxWidth()) {
                KitTextField(
                    value = mobile,
                    onValueChange = { next ->
                        mobile = next.filter(Char::isDigit).take(10)
                    },
                    label = strings.mobileLabel,
                    placeholder = strings.mobilePlaceholder,
                    error = state.mobileError,
                    enabled = !state.loading,
                    maxLength = 10,
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Number,
                        autoCorrectEnabled = false,
                        imeAction = ImeAction.Next,
                    ),
                    modifier = Modifier.kitFormField(formFocus, "mobile").testTag("signin-mobile"),
                )

                KitMaskedTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = strings.passwordLabel,
                    error = state.passwordError,
                    enabled = !state.loading,
                    blockPaste = true,
                    pasteBlockedHint = strings.passwordPasteBlocked,
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Password,
                        autoCorrectEnabled = false,
                        imeAction = ImeAction.Next,
                    ),
                    // The default "next" could stop on the reveal button.
                    keyboardActions = KeyboardActions(onNext = { formFocus.focusRequester("captcha").requestFocus() }),
                    modifier = Modifier.kitFormField(formFocus, "password").testTag("signin-password"),
                )

                val captchaBitmap = remember(state.captchaImage) {
                    decodeCaptchaBitmap(state.captchaImage)
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = strings.captchaQuestionLabel,
                            style = KitTheme.type.caption,
                            color = colors.textSecondary,
                        )
                        if (captchaBitmap != null) {
                            Image(
                                bitmap = captchaBitmap,
                                contentDescription = strings.captchaImageAlt,
                                contentScale = ContentScale.Fit,
                                modifier = Modifier
                                    .width(160.dp)
                                    .height(52.dp)
                                    .testTag("signin-captcha-image"),
                            )
                        } else {
                            Text(
                                text = "…",
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                                modifier = Modifier.testTag("signin-captcha-challenge"),
                            )
                        }
                    }
                    IconButton(
                        onClick = onRefreshCaptcha,
                        enabled = !state.captchaLoading && !state.loading,
                        modifier = Modifier.testTag("signin-captcha-refresh"),
                    ) {
                        Icon(
                            imageVector = Icons.Default.Refresh,
                            contentDescription = strings.captchaRefresh,
                            tint = colors.primary,
                        )
                    }
                }

                KitTextField(
                    value = captcha,
                    onValueChange = { next ->
                        captcha = next.filter(Char::isDigit).take(state.captchaLength)
                    },
                    label = strings.captchaLabel,
                    error = state.captchaError,
                    enabled = !state.loading,
                    maxLength = state.captchaLength,
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Number,
                        autoCorrectEnabled = false,
                        imeAction = ImeAction.Done,
                    ),
                    keyboardActions = KeyboardActions(
                        onDone = {
                            if (!state.loading) onSubmit(mobile, password, captcha)
                        },
                    ),
                    modifier = Modifier.kitFormField(formFocus, "captcha").testTag("signin-captcha"),
                )

                Spacer(modifier = Modifier.height(spacing.xs))

                KitButton(
                    label = strings.continueLabel,
                    busyLabel = strings.signingInLabel,
                    loading = state.loading,
                    enabled = !state.loading,
                    onClick = { onSubmit(mobile, password, captcha) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("signin-submit"),
                )

                KitButton(
                    label = strings.forgotPasswordLabel,
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                    enabled = !state.loading,
                    onClick = onForgotPassword,
                    modifier = Modifier
                        .align(Alignment.CenterHorizontally)
                        .testTag("signin-forgot-password"),
                )
            }

            Box(modifier = Modifier.testTag("signin-intro-poster")) {
                PosterCarousel(
                    items = listOf(
                        PosterItem(
                            id = "prelogin-app-intro",
                            title = strings.appDescriptor,
                            icon = Icons.Filled.Lock,
                        ),
                        PosterItem(
                            id = "prelogin-bills-recharge",
                            title = strings.posterBillsRecharge,
                            icon = Icons.Filled.Phone,
                        ),
                        PosterItem(
                            id = "prelogin-money-transfer",
                            title = strings.posterMoneyTransfer,
                            icon = Icons.AutoMirrored.Filled.Send,
                        ),
                    ),
                )
            }

            SignInLegalLinks(onOpenLegal = onOpenLegal)

            AuthTrustFooter(appVersionLabel = appVersionLabel)
        }
    }
}

@Composable
private fun OtpVerifyScreen(
    state: SignInUiState,
    logoUrl: String?,
    appVersionLabel: String,
    onSubmit: (String) -> Unit,
    onResend: () -> Unit,
    onBack: () -> Unit,
    screenTag: String = "otp-screen",
    inputTag: String = "otp-input",
    submitTag: String = "otp-submit",
) {
    val colors = KitTheme.colors
    val strings = rememberAppStrings()
    val spacing = KitTheme.spacing
    var code by remember { mutableStateOf("") }

    LaunchedEffect(state.otpError, state.attemptsLeft) {
        if (!state.otpError.isNullOrBlank()) {
            code = ""
        }
    }

    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val attempts = state.attemptsLeft?.let { AppStrings.attemptsLeftText(it, lang) }
    val errorText = listOfNotNull(
        state.otpError?.takeIf { it.isNotBlank() },
        attempts,
    ).joinToString(" ").ifBlank { null }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .imePadding()
            .navigationBarsPadding()
            .testTag(screenTag),
    ) {
        PreAuthHeroHeader(
            title = strings.otpTitle,
            subtitle = strings.otpHeroSubtitle,
            logoUrl = logoUrl,
            onBack = onBack,
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            Text(
                text = strings.otpSubtitlePrefix + state.maskedMobile,
                style = KitTheme.type.body,
                color = colors.textSecondary,
            )
            KitCard(modifier = Modifier.fillMaxWidth()) {
                KitDigitInput(
                    value = code,
                    onValueChange = { code = it },
                    label = strings.otpLabel,
                    length = 6,
                    masked = false,
                    helperText = strings.otpHelper,
                    error = errorText,
                    enabled = !state.loading,
                    modifier = Modifier.testTag(inputTag),
                )
                KitResendTimer(
                    resendInSeconds = state.resendInSeconds,
                    sendsLeft = state.sendsLeft,
                    onResend = onResend,
                    resendLabel = strings.otpResendLabel,
                    noMoreSendsLabel = strings.otpNoMoreSends,
                    enabled = !state.loading,
                )
                KitButton(
                    label = strings.otpVerifyLabel,
                    busyLabel = strings.otpVerifyingLabel,
                    loading = state.loading,
                    enabled = !state.loading && code.length == 6,
                    onClick = {
                        val submitted = code
                        code = ""
                        onSubmit(submitted)
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag(submitTag),
                )
            }
            AuthTrustFooter(appVersionLabel = appVersionLabel)
        }
    }
}

@Composable
private fun SimBindingDisclosureScreen(
    state: SignInUiState,
    logoUrl: String?,
    appVersionLabel: String,
    hasPermissions: (Context) -> Boolean,
    onPermissionsResult: (Context, Boolean) -> Unit,
    onFallbackToSmsOtp: () -> Unit,
    onBack: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberAppStrings()
    val spacing = KitTheme.spacing
    val context = LocalContext.current
    val launcher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) { grants ->
        val granted = grants[Manifest.permission.READ_PHONE_STATE] == true &&
            grants[Manifest.permission.SEND_SMS] == true
        onPermissionsResult(context, granted || hasPermissions(context))
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .navigationBarsPadding()
            .testTag("sim-binding-disclosure-screen"),
    ) {
        PreAuthHeroHeader(
            title = strings.simBindingTitle,
            subtitle = strings.simBindingDisclosureSubtitle,
            logoUrl = logoUrl,
            onBack = onBack,
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            if (state.simBindingPermissionDenied && !state.simBindingError.isNullOrBlank()) {
                KitAlertBanner(
                    severity = KitAlertSeverity.Warning,
                    message = state.simBindingError,
                    modifier = Modifier.testTag("sim-binding-permission-error"),
                )
            }
            KitCard(modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = strings.simBindingDisclosureBody,
                    style = KitTheme.type.body,
                    color = colors.textPrimary,
                )
                Text(
                    text = "${strings.simBindingPermissionPhoneTitle}: ${strings.simBindingPermissionPhoneDesc}",
                    style = KitTheme.type.small,
                    color = colors.textSecondary,
                )
                Text(
                    text = "${strings.simBindingPermissionSmsTitle}: ${strings.simBindingPermissionSmsDesc}",
                    style = KitTheme.type.small,
                    color = colors.textSecondary,
                )
                KitButton(
                    label = if (state.simBindingPermissionDenied) {
                        strings.simBindingGrantPermissionLabel
                    } else {
                        strings.continueLabel
                    },
                    enabled = !state.loading,
                    onClick = {
                        if (hasPermissions(context)) {
                            onPermissionsResult(context, true)
                        } else {
                            launcher.launch(
                                arrayOf(
                                    Manifest.permission.READ_PHONE_STATE,
                                    Manifest.permission.SEND_SMS,
                                ),
                            )
                        }
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag(
                            if (state.simBindingPermissionDenied) {
                                "sim-binding-grant-permission"
                            } else {
                                "sim-binding-continue"
                            },
                        ),
                )
                if (state.simBindingPermissionDenied) {
                    KitButton(
                        label = strings.simBindingOpenSettingsLabel,
                        variant = KitButtonVariant.Outline,
                        size = KitButtonSize.Sm,
                        onClick = {
                            val intent = Intent(
                                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.fromParts("package", context.packageName, null),
                            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            context.startActivity(intent)
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("sim-binding-open-settings"),
                    )
                }
                KitButton(
                    label = strings.simBindingFallbackOtpLabel,
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                    enabled = !state.loading,
                    onClick = onFallbackToSmsOtp,
                    modifier = Modifier
                        .align(Alignment.CenterHorizontally)
                        .testTag("sim-binding-fallback-otp"),
                )
            }
            AuthTrustFooter(appVersionLabel = appVersionLabel)
        }
    }
}

@Composable
private fun SimBindingSimSelectScreen(
    state: SignInUiState,
    logoUrl: String?,
    appVersionLabel: String,
    onSelectSim: (Int) -> Unit,
    onSendSms: (Context) -> Unit,
    onFallbackToSmsOtp: () -> Unit,
    onBack: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberAppStrings()
    val spacing = KitTheme.spacing
    val context = LocalContext.current

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .navigationBarsPadding()
            .testTag("sim-binding-sim-select-screen"),
    ) {
        PreAuthHeroHeader(
            title = strings.simBindingSelectSimTitle,
            subtitle = strings.simBindingSelectSimSubtitle,
            logoUrl = logoUrl,
            onBack = onBack,
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            if (state.simSlots.isEmpty()) {
                KitErrorState(
                    title = strings.simBindingSelectSimTitle,
                    message = state.simBindingError ?: strings.simBindingNoSimError,
                    retryLabel = strings.simBindingFallbackOtpLabel,
                    onRetry = onFallbackToSmsOtp,
                    modifier = Modifier.testTag("sim-binding-no-sim-error"),
                )
            } else {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    val selectedSlot = state.simSlots.firstOrNull {
                        it.subscriptionId == state.selectedSimSubscriptionId
                    }
                    KitRadioGroup(
                        options = state.simSlots,
                        selected = selectedSlot,
                        onSelect = { onSelectSim(it.subscriptionId) },
                        optionLabel = { slot ->
                            if (slot.carrierName.isNotBlank()) {
                                "${slot.displayName} (${slot.carrierName})"
                            } else {
                                slot.displayName
                            }
                        },
                        modifier = Modifier.testTag("sim-binding-sim-list"),
                        optionTestTag = { slot -> "sim-binding-sim-${slot.subscriptionId}" },
                    )
                    if (!state.simBindingError.isNullOrBlank()) {
                        KitAlertBanner(
                            severity = KitAlertSeverity.Warning,
                            message = state.simBindingError,
                            modifier = Modifier.testTag("sim-binding-sim-error"),
                        )
                    }
                    KitButton(
                        label = strings.simBindingSendSmsLabel,
                        busyLabel = strings.simBindingSendingLabel,
                        loading = state.loading,
                        enabled = !state.loading && selectedSlot != null,
                        onClick = { onSendSms(context) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("sim-binding-send"),
                    )
                    KitButton(
                        label = strings.simBindingFallbackOtpLabel,
                        variant = KitButtonVariant.Text,
                        size = KitButtonSize.Sm,
                        enabled = !state.loading,
                        onClick = onFallbackToSmsOtp,
                        modifier = Modifier
                            .align(Alignment.CenterHorizontally)
                            .testTag("sim-binding-fallback-otp"),
                    )
                }
            }
            AuthTrustFooter(appVersionLabel = appVersionLabel)
        }
    }
}

@Composable
private fun SimBindingPollingScreen(
    state: SignInUiState,
    logoUrl: String?,
    appVersionLabel: String,
    onRetry: () -> Unit,
    onFallbackToSmsOtp: () -> Unit,
    onBack: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberAppStrings()
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .navigationBarsPadding()
            .testTag("sim-binding-polling-screen"),
    ) {
        PreAuthHeroHeader(
            title = strings.simBindingPollingTitle,
            subtitle = strings.simBindingPollingSubtitle,
            logoUrl = logoUrl,
            onBack = onBack,
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            if (state.loading && state.simBindingError == null) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .testTag("sim-binding-polling-progress"),
                    contentAlignment = Alignment.Center,
                ) {
                    KitLoadingScreen(label = "${strings.simBindingPollingSubtitle} (${state.simBindingAttempt}/${state.simBindingMaxAttempts})")
                }
            } else {
                KitErrorState(
                    title = strings.simBindingPollingTitle,
                    message = state.simBindingError ?: strings.simBindingTimeoutError,
                    retryLabel = strings.simBindingRetryLabel,
                    onRetry = onRetry,
                    modifier = Modifier.testTag("sim-binding-polling-error"),
                )
                KitButton(
                    label = strings.simBindingFallbackOtpLabel,
                    variant = KitButtonVariant.Outline,
                    onClick = onFallbackToSmsOtp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("sim-binding-fallback-otp"),
                )
            }
            AuthTrustFooter(appVersionLabel = appVersionLabel)
        }
    }
}

@Composable
private fun PinSetupScreen(
    state: SignInUiState,
    logoUrl: String?,
    appVersionLabel: String,
    onSubmit: (pin: String, confirmPin: String) -> Unit,
    onBack: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberAppStrings()
    val spacing = KitTheme.spacing
    var pin by remember { mutableStateOf("") }
    var confirmPin by remember { mutableStateOf("") }
    val formFocus = rememberKitFormFocusState("pin", "confirmPin")
    val fieldErrors = remember(state.pinError, state.confirmPinError) {
        mapOf("pin" to state.pinError, "confirmPin" to state.confirmPinError)
    }
    KitScrollToFirstErrorEffect(errors = fieldErrors, formState = formFocus)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .imePadding()
            .navigationBarsPadding(),
    ) {
        PreAuthHeroHeader(
            title = strings.pinSetupTitle,
            subtitle = strings.pinSetupSubtitle,
            logoUrl = logoUrl,
            onBack = onBack,
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            KitCard(modifier = Modifier.fillMaxWidth()) {
                KitDigitInput(
                    value = pin,
                    onValueChange = { pin = it },
                    label = strings.pinLabel,
                    length = 6,
                    masked = true,
                    helperText = strings.pinWeakHint,
                    error = state.pinError,
                    enabled = !state.loading,
                    modifier = Modifier.kitFormField(formFocus, "pin").testTag("pin-setup-input"),
                )
                KitDigitInput(
                    value = confirmPin,
                    onValueChange = { confirmPin = it },
                    label = strings.pinConfirmLabel,
                    length = 6,
                    masked = true,
                    error = state.confirmPinError,
                    enabled = !state.loading,
                    modifier = Modifier.kitFormField(formFocus, "confirmPin").testTag("pin-setup-confirm"),
                )
                KitButton(
                    label = strings.pinSaveLabel,
                    busyLabel = strings.pinSavingLabel,
                    loading = state.loading,
                    enabled = !state.loading && pin.length == 6 && confirmPin.length == 6,
                    onClick = { onSubmit(pin, confirmPin) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("pin-setup-submit"),
                )
            }
            AuthTrustFooter(appVersionLabel = appVersionLabel)
        }
    }
}

@Composable
private fun BiometricOfferScreen(
    loading: Boolean,
    logoUrl: String?,
    appVersionLabel: String,
    onEnable: () -> Unit,
    onSkip: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberAppStrings()
    val spacing = KitTheme.spacing
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .navigationBarsPadding(),
    ) {
        PreAuthHeroHeader(
            title = strings.biometricOfferTitle,
            subtitle = strings.pinSetupHeroSubtitle,
            logoUrl = logoUrl,
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            KitCard(modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                ) {
                    Icon(
                        imageVector = Icons.Default.Lock,
                        contentDescription = null,
                        tint = colors.primary,
                    )
                    Text(
                        text = strings.biometricOfferBody,
                        style = KitTheme.type.body,
                        color = colors.textSecondary,
                        textAlign = TextAlign.Center,
                    )
                    KitButton(
                        label = strings.biometricEnableLabel,
                        loading = loading,
                        enabled = !loading,
                        onClick = onEnable,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("biometric-enable"),
                    )
                    KitButton(
                        label = strings.biometricSkipLabel,
                        variant = KitButtonVariant.Outline,
                        enabled = !loading,
                        onClick = onSkip,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("biometric-skip"),
                    )
                }
            }
            AuthTrustFooter(appVersionLabel = appVersionLabel)
        }
    }
}

@Composable
private fun UnlockScreen(
    state: SignInUiState,
    logoUrl: String?,
    appVersionLabel: String,
    agentCode: String?,
    onSubmitPin: (String) -> Unit,
    onUseBiometric: () -> Unit,
    onForgotPin: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberAppStrings()
    val spacing = KitTheme.spacing
    var pin by remember { mutableStateOf("") }

    LaunchedEffect(state.unlockError, state.attemptsLeft) {
        if (!state.unlockError.isNullOrBlank()) {
            pin = ""
        }
    }

    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val attempts = state.attemptsLeft?.let { AppStrings.attemptsLeftText(it, lang) }
    val errorText = listOfNotNull(
        state.unlockError?.takeIf { it.isNotBlank() },
        attempts,
    ).joinToString(" ").ifBlank { null }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .imePadding()
            .navigationBarsPadding(),
    ) {
        PreAuthHeroHeader(
            title = strings.unlockTitle,
            subtitle = strings.unlockSubtitle,
            logoUrl = logoUrl,
            agentChip = {
                AgentGreetingBadge(
                    greeting = istTimeGreeting(strings = strings),
                    agentCode = agentCode,
                    maskedMobile = state.maskedMobile,
                )
            },
        )

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            if (!state.sessionNotice.isNullOrBlank()) {
                KitAlertBanner(
                    severity = KitAlertSeverity.Info,
                    message = state.sessionNotice,
                )
            }
            KitCard(modifier = Modifier.fillMaxWidth()) {
                KitDigitInput(
                    value = pin,
                    onValueChange = { pin = it },
                    label = strings.unlockPinLabel,
                    length = 6,
                    masked = true,
                    error = errorText,
                    enabled = !state.loading,
                    modifier = Modifier.testTag("unlock-pin-input"),
                )
                KitButton(
                    label = strings.unlockLabel,
                    busyLabel = strings.unlockingLabel,
                    loading = state.loading,
                    enabled = !state.loading && pin.length == 6,
                    onClick = {
                        val submitted = pin
                        pin = ""
                        onSubmitPin(submitted)
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("unlock-submit"),
                )
                if (state.biometricEnabled && state.biometricHardwareAvailable) {
                    KitButton(
                        label = strings.unlockWithBiometricLabel,
                        variant = KitButtonVariant.Outline,
                        enabled = !state.loading,
                        onClick = onUseBiometric,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("unlock-biometric"),
                    )
                }
                KitButton(
                    label = strings.forgotPinLabel,
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                    enabled = !state.loading,
                    onClick = onForgotPin,
                    modifier = Modifier
                        .align(Alignment.CenterHorizontally)
                        .testTag("unlock-forgot-pin"),
                )
            }
            AuthTrustFooter(appVersionLabel = appVersionLabel)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SignInLegalLinks(onOpenLegal: (LegalDocument) -> Unit) {
    FlowRow(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("signin-legal-links"),
        horizontalArrangement = Arrangement.Center,
    ) {
        listOf(LegalDocument.TERMS, LegalDocument.PRIVACY, LegalDocument.PERMISSIONS).forEach { doc ->
            KitButton(
                label = doc.title,
                onClick = { onOpenLegal(doc) },
                variant = KitButtonVariant.Text,
                size = KitButtonSize.Sm,
                modifier = Modifier.testTag("signin-legal-${doc.name.lowercase()}"),
            )
        }
    }
}

internal fun decodeCaptchaBitmap(dataUri: String?): ImageBitmap? {
    if (dataUri.isNullOrBlank()) return null
    val raw = dataUri.substringAfter("base64,", missingDelimiterValue = dataUri)
    return runCatching {
        val bytes = Base64.decode(raw, Base64.DEFAULT)
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
    }.getOrNull()
}
