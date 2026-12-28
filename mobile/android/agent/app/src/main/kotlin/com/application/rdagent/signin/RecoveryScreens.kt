package com.application.rdagent.signin

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import com.application.rdagent.AppStrings
import com.application.rdagent.AuthTrustFooter
import com.application.rdagent.PreAuthHeroHeader
import com.application.rdagent.common.auth.NewPasswordRule
import com.application.rdagent.rememberAppStrings
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDigitInput
import dev.rd.kit.ui.components.KitMaskedTextField
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
import dev.rd.kit.ui.theme.KitTheme

@Composable
internal fun RecoveryMobileScreen(
    state: SignInUiState,
    logoUrl: String?,
    appVersionLabel: String,
    onRefreshCaptcha: () -> Unit,
    onSubmit: (mobile: String, captcha: String) -> Unit,
    onBack: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberAppStrings()
    val spacing = KitTheme.spacing
    var mobile by remember { mutableStateOf("") }
    var captcha by remember { mutableStateOf("") }
    val formFocus = rememberKitFormFocusState("mobile", "captcha")
    val fieldErrors = remember(state.recoveryMobileError, state.captchaError) {
        mapOf("mobile" to state.recoveryMobileError, "captcha" to state.captchaError)
    }
    KitScrollToFirstErrorEffect(errors = fieldErrors, formState = formFocus)

    LaunchedEffect(state.captchaId) {
        captcha = ""
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .imePadding()
            .navigationBarsPadding()
            .testTag("recovery-mobile-screen"),
    ) {
        PreAuthHeroHeader(
            title = strings.recoveryTitle,
            subtitle = strings.recoverySubtitle,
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
                KitTextField(
                    value = mobile,
                    onValueChange = { next ->
                        mobile = next.filter(Char::isDigit).take(10)
                    },
                    label = strings.mobileLabel,
                    placeholder = strings.mobilePlaceholder,
                    error = state.recoveryMobileError,
                    enabled = !state.loading,
                    maxLength = 10,
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Number,
                        autoCorrectEnabled = false,
                        imeAction = ImeAction.Next,
                    ),
                    modifier = Modifier.kitFormField(formFocus, "mobile").testTag("recovery-mobile"),
                )

                CaptchaSection(
                    captchaId = state.captchaId,
                    image = state.captchaImage,
                    captchaLength = state.captchaLength,
                    expiresInSeconds = state.captchaExpiresInSeconds,
                    captcha = captcha,
                    onCaptchaChange = { captcha = it },
                    error = state.captchaError,
                    loading = state.loading,
                    captchaLoading = state.captchaLoading,
                    onRefreshCaptcha = onRefreshCaptcha,
                    onDone = { onSubmit(mobile, captcha) },
                    captchaModifier = Modifier.kitFormField(formFocus, "captcha"),
                )

                Spacer(modifier = Modifier.height(spacing.xs))

                KitButton(
                    label = strings.continueLabel,
                    loading = state.loading,
                    enabled = !state.loading,
                    onClick = { onSubmit(mobile, captcha) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("recovery-mobile-submit"),
                )

                KitButton(
                    label = strings.backLabel,
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                    enabled = !state.loading,
                    onClick = onBack,
                    modifier = Modifier
                        .align(Alignment.CenterHorizontally)
                        .testTag("recovery-back-signin"),
                )
            }
            AuthTrustFooter(appVersionLabel = appVersionLabel)
        }
    }
}

@Composable
internal fun RecoveryResendScreen(
    state: SignInUiState,
    logoUrl: String?,
    appVersionLabel: String,
    onRefreshCaptcha: () -> Unit,
    onSubmit: (captcha: String) -> Unit,
    onBackToOtp: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberAppStrings()
    val spacing = KitTheme.spacing
    var captcha by remember { mutableStateOf("") }

    LaunchedEffect(state.captchaId) {
        captcha = ""
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .imePadding()
            .navigationBarsPadding()
            .testTag("recovery-resend-screen"),
    ) {
        PreAuthHeroHeader(
            title = strings.recoveryResendTitle,
            subtitle = strings.recoveryResendSubtitle,
            logoUrl = logoUrl,
            onBack = onBackToOtp,
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            KitCard(modifier = Modifier.fillMaxWidth()) {
                CaptchaSection(
                    captchaId = state.captchaId,
                    image = state.captchaImage,
                    captchaLength = state.captchaLength,
                    expiresInSeconds = state.captchaExpiresInSeconds,
                    captcha = captcha,
                    onCaptchaChange = { captcha = it },
                    error = state.captchaError,
                    loading = state.loading,
                    captchaLoading = state.captchaLoading,
                    onRefreshCaptcha = onRefreshCaptcha,
                    onDone = { onSubmit(captcha) },
                )

                Spacer(modifier = Modifier.height(spacing.xs))

                KitButton(
                    label = strings.recoverySendNewOtpLabel,
                    loading = state.loading,
                    enabled = !state.loading,
                    onClick = { onSubmit(captcha) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("recovery-resend-submit"),
                )

                KitButton(
                    label = strings.recoveryBackToOtpLabel,
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                    enabled = !state.loading,
                    onClick = onBackToOtp,
                    modifier = Modifier
                        .align(Alignment.CenterHorizontally)
                        .testTag("recovery-resend-back"),
                )
            }
            AuthTrustFooter(appVersionLabel = appVersionLabel)
        }
    }
}

@Composable
internal fun RecoveryResetScreen(
    state: SignInUiState,
    logoUrl: String?,
    appVersionLabel: String,
    onSubmit: (
        secretType: RecoverySecretType,
        secret: String,
        proofType: RecoveryProofType,
        proofValue: String,
        newPassword: String,
    ) -> Unit,
    onBack: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberAppStrings()
    val spacing = KitTheme.spacing

    var secretType by remember { mutableStateOf(RecoverySecretType.TPIN) }
    var secret by remember { mutableStateOf("") }
    var proofType by remember { mutableStateOf(RecoveryProofType.PAN) }
    var proofValue by remember { mutableStateOf("") }
    var newPassword by remember { mutableStateOf("") }
    val formFocus = rememberKitFormFocusState("secret", "proof", "newPassword")

    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val attempts = state.attemptsLeft?.let { AppStrings.attemptsLeftText(it, lang) }
    val proofErrorText = listOfNotNull(
        state.recoveryProofError?.takeIf { it.isNotBlank() },
        attempts,
    ).joinToString(" ").ifBlank { null }
    val fieldErrors = remember(state.recoverySecretError, proofErrorText, state.recoveryPasswordError) {
        mapOf(
            "secret" to state.recoverySecretError,
            "proof" to proofErrorText,
            "newPassword" to state.recoveryPasswordError,
        )
    }
    KitScrollToFirstErrorEffect(errors = fieldErrors, formState = formFocus)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .imePadding()
            .navigationBarsPadding()
            .testTag("recovery-reset-screen"),
    ) {
        PreAuthHeroHeader(
            title = strings.recoveryResetTitle,
            subtitle = strings.recoveryResetSubtitle,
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
                    value = secret,
                    onValueChange = { secret = it },
                    label = if (secretType == RecoverySecretType.TPIN) {
                        strings.recoveryTpinLabel
                    } else {
                        strings.recoveryWebPinLabel
                    },
                    length = 6,
                    masked = true,
                    error = state.recoverySecretError,
                    enabled = !state.loading,
                    modifier = Modifier.kitFormField(formFocus, "secret").testTag("recovery-secret-input"),
                )

                KitButton(
                    label = if (secretType == RecoverySecretType.TPIN) {
                        strings.recoveryUseWebPinLabel
                    } else {
                        strings.recoveryUseTpinLabel
                    },
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                    enabled = !state.loading,
                    onClick = {
                        secretType = if (secretType == RecoverySecretType.TPIN) {
                            RecoverySecretType.PIN
                        } else {
                            RecoverySecretType.TPIN
                        }
                        secret = ""
                    },
                    modifier = Modifier
                        .align(Alignment.End)
                        .testTag(
                            if (secretType == RecoverySecretType.TPIN) {
                                "recovery-secret-pin"
                            } else {
                                "recovery-secret-tpin"
                            },
                        ),
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(spacing.sm),
                ) {
                    KitButton(
                        label = strings.recoveryPanLabel,
                        variant = if (proofType == RecoveryProofType.PAN) {
                            KitButtonVariant.Primary
                        } else {
                            KitButtonVariant.Outline
                        },
                        size = KitButtonSize.Sm,
                        enabled = !state.loading,
                        onClick = {
                            if (proofType != RecoveryProofType.PAN) {
                                proofType = RecoveryProofType.PAN
                                proofValue = ""
                            }
                        },
                        modifier = Modifier
                            .weight(1f)
                            .testTag("recovery-proof-pan"),
                    )
                    KitButton(
                        label = strings.recoveryDobLabel,
                        variant = if (proofType == RecoveryProofType.DOB) {
                            KitButtonVariant.Primary
                        } else {
                            KitButtonVariant.Outline
                        },
                        size = KitButtonSize.Sm,
                        enabled = !state.loading,
                        onClick = {
                            if (proofType != RecoveryProofType.DOB) {
                                proofType = RecoveryProofType.DOB
                                proofValue = ""
                            }
                        },
                        modifier = Modifier
                            .weight(1f)
                            .testTag("recovery-proof-dob"),
                    )
                }

                if (proofType == RecoveryProofType.PAN) {
                    KitMaskedTextField(
                        value = proofValue,
                        onValueChange = { next -> proofValue = next.uppercase().take(10) },
                        label = strings.recoveryPanLabel,
                        error = proofErrorText,
                        maxLength = 10,
                        enabled = !state.loading,
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Text,
                            autoCorrectEnabled = false,
                            imeAction = ImeAction.Next,
                        ),
                        resetKey = proofType,
                        modifier = Modifier.kitFormField(formFocus, "proof").testTag("recovery-proof-input"),
                    )
                } else {
                    KitTextField(
                        value = proofValue,
                        onValueChange = { proofValue = it.take(10) },
                        label = strings.recoveryDobLabel,
                        placeholder = strings.recoveryDobPlaceholder,
                        error = proofErrorText,
                        maxLength = 10,
                        enabled = !state.loading,
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Text,
                            autoCorrectEnabled = false,
                            imeAction = ImeAction.Next,
                        ),
                        modifier = Modifier.kitFormField(formFocus, "proof").testTag("recovery-proof-input"),
                    )
                }

                KitMaskedTextField(
                    value = newPassword,
                    onValueChange = { newPassword = it },
                    label = strings.recoveryNewPasswordLabel,
                    helperText = strings.recoveryPasswordHint,
                    error = state.recoveryPasswordError,
                    maxLength = NewPasswordRule.MAX_LENGTH,
                    enabled = !state.loading,
                    blockPaste = true,
                    pasteBlockedHint = strings.passwordPasteBlocked,
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Password,
                        autoCorrectEnabled = false,
                        imeAction = ImeAction.Done,
                    ),
                    keyboardActions = KeyboardActions(
                        onDone = {
                            if (!state.loading) {
                                onSubmit(secretType, secret, proofType, proofValue, newPassword)
                            }
                        },
                    ),
                    modifier = Modifier.kitFormField(formFocus, "newPassword").testTag("recovery-new-password"),
                )

                Spacer(modifier = Modifier.height(spacing.xs))

                KitButton(
                    label = strings.recoveryResetSubmitLabel,
                    busyLabel = strings.recoveryResettingLabel,
                    loading = state.loading,
                    enabled = !state.loading,
                    onClick = { onSubmit(secretType, secret, proofType, proofValue, newPassword) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("recovery-reset-submit"),
                )
            }
            AuthTrustFooter(appVersionLabel = appVersionLabel)
        }
    }
}

@Composable
internal fun RecoverySuccessScreen(
    logoUrl: String?,
    appVersionLabel: String,
    onGoToSignIn: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberAppStrings()
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .navigationBarsPadding()
            .testTag("recovery-success-screen"),
    ) {
        PreAuthHeroHeader(
            title = strings.recoverySuccessTitle,
            subtitle = strings.recoveryTitle,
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
                KitAlertBanner(
                    severity = KitAlertSeverity.Success,
                    message = strings.recoverySuccessMessage,
                    modifier = Modifier.testTag("recovery-success-banner"),
                )
                Spacer(modifier = Modifier.height(spacing.sm))
                KitButton(
                    label = strings.recoveryGoToSignInLabel,
                    onClick = onGoToSignIn,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("recovery-success-signin"),
                )
            }
            AuthTrustFooter(appVersionLabel = appVersionLabel)
        }
    }
}

@Composable
private fun CaptchaSection(
    captchaId: String?,
    image: String?,
    captchaLength: Int,
    expiresInSeconds: Int,
    captcha: String,
    onCaptchaChange: (String) -> Unit,
    error: String?,
    loading: Boolean,
    captchaLoading: Boolean,
    onRefreshCaptcha: () -> Unit,
    onDone: () -> Unit,
    captchaModifier: Modifier = Modifier,
) {
    val colors = KitTheme.colors
    val strings = rememberAppStrings()
    val captchaBitmap = remember(image) { decodeCaptchaBitmap(image) }

    LaunchedEffect(captchaId, expiresInSeconds) {
        if (captchaId != null && expiresInSeconds > 0) {
            delay((expiresInSeconds - 5).coerceAtLeast(1) * 1000L)
            onRefreshCaptcha()
        }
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
                        .testTag("recovery-captcha-image"),
                )
            } else {
                Text(
                    text = "…",
                    style = KitTheme.type.sectionTitle,
                    color = colors.textPrimary,
                    modifier = Modifier.testTag("recovery-captcha-challenge"),
                )
            }
        }
        IconButton(
            onClick = onRefreshCaptcha,
            enabled = !captchaLoading && !loading,
            modifier = Modifier.testTag("recovery-captcha-refresh"),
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
            onCaptchaChange(next.filter(Char::isDigit).take(captchaLength))
        },
        label = strings.captchaLabel,
        error = error,
        enabled = !loading,
        maxLength = captchaLength,
        keyboardOptions = KeyboardOptions(
            keyboardType = KeyboardType.Number,
            autoCorrectEnabled = false,
            imeAction = ImeAction.Done,
        ),
        keyboardActions = KeyboardActions(
            onDone = {
                if (!loading) onDone()
            },
        ),
        modifier = captchaModifier.testTag("recovery-captcha"),
    )
}
