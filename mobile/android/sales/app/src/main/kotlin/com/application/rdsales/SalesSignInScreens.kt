package com.application.rdsales

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun SalesSignInScreen(
    state: SalesSignInUiState,
    strings: SalesMessageSet,
    developerPanel: SalesDeveloperPanel?,
    onRefreshCaptcha: () -> Unit,
    onSubmitLogin: (mobile: String, captchaAnswer: String) -> Unit,
    onSubmitOtp: (code: String) -> Unit,
    onResendOtp: () -> Unit,
    onChangeNumber: () -> Unit,
    onDismissSessionNotice: () -> Unit,
    onDismissOutcomeError: () -> Unit,
) {
    val colors = KitTheme.colors
    var mobile by rememberSaveable { mutableStateOf("") }
    var captchaAnswer by rememberSaveable { mutableStateOf("") }
    var otpCode by rememberSaveable { mutableStateOf("") }
    var showDevDialog by remember { mutableStateOf(false) }

    LaunchedEffect(state.captchaId) {
        captchaAnswer = ""
    }
    LaunchedEffect(state.step) {
        if (state.step != SalesSignInStep.OTP) otpCode = ""
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .safeDrawingPadding(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(horizontal = 20.dp, vertical = 24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            val headerContent: @Composable () -> Unit = {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(
                            text = strings.appTitle,
                            style = KitTheme.type.pageTitle,
                            color = colors.textPrimary,
                            modifier = Modifier.semantics { heading() },
                        )
                        developerPanel?.badge?.invoke()
                    }
                    Text(
                        text = strings.appSubtitle,
                        style = KitTheme.type.body,
                        color = colors.textSecondary,
                    )
                }
            }
            if (developerPanel != null) {
                developerPanel.Trigger(onOpen = { showDevDialog = true }, content = headerContent)
            } else {
                headerContent()
            }

            state.sessionNotice?.let { notice ->
                KitAlertBanner(
                    severity = KitAlertSeverity.Warning,
                    message = notice,
                    actionLabel = strings.okButton,
                    onAction = onDismissSessionNotice,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("sales-signin-session-notice"),
                )
            }

            when (state.step) {
                SalesSignInStep.SIGN_IN -> {
                    KitCard(
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("sales-signin-root"),
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            Text(
                                text = strings.signInTitle,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                            )
                            Text(
                                text = strings.signInSubtitle,
                                style = KitTheme.type.body,
                                color = colors.textSecondary,
                            )
                            KitTextField(
                                value = mobile,
                                onValueChange = { next ->
                                    if (next.length <= 10 && next.all { it.isDigit() }) {
                                        mobile = next
                                    }
                                },
                                label = strings.mobileLabel,
                                placeholder = strings.mobileHint,
                                error = state.mobileError,
                                enabled = !state.loading,
                                keyboardOptions = KeyboardOptions(
                                    keyboardType = KeyboardType.Phone,
                                    imeAction = ImeAction.Next,
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("sales-signin-mobile-input"),
                            )

                            val captchaBitmap = remember(state.captchaImage) {
                                decodeSalesCaptchaBitmap(state.captchaImage)
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(52.dp)
                                        .border(1.dp, colors.border, KitTheme.shapes.control)
                                        .background(colors.surfaceSubtle, KitTheme.shapes.control),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    when {
                                        state.captchaLoading -> CircularProgressIndicator(
                                            modifier = Modifier.size(20.dp),
                                            strokeWidth = 2.dp,
                                        )
                                        captchaBitmap != null -> Image(
                                            bitmap = captchaBitmap,
                                            contentDescription = strings.captchaLabel,
                                            contentScale = ContentScale.Fit,
                                            modifier = Modifier
                                                .fillMaxSize()
                                                .padding(4.dp)
                                                .testTag("sales-signin-captcha-image"),
                                        )
                                        else -> Text(
                                            text = state.captchaImage?.takeIf { !it.startsWith("data:") } ?: "—",
                                            style = KitTheme.type.sectionTitle,
                                            color = colors.textPrimary,
                                            modifier = Modifier.testTag("sales-signin-captcha-text"),
                                        )
                                    }
                                }
                                IconButton(
                                    onClick = onRefreshCaptcha,
                                    enabled = !state.loading && !state.captchaLoading,
                                    modifier = Modifier
                                        .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
                                        .semantics { contentDescription = strings.captchaRefreshDesc }
                                        .testTag("sales-signin-captcha-refresh"),
                                ) {
                                    Icon(
                                        imageVector = Icons.Filled.Refresh,
                                        contentDescription = strings.captchaRefreshDesc,
                                        tint = colors.primary,
                                    )
                                }
                            }

                            KitTextField(
                                value = captchaAnswer,
                                onValueChange = { captchaAnswer = it },
                                label = strings.captchaLabel,
                                placeholder = strings.captchaHint,
                                error = state.captchaError,
                                enabled = !state.loading,
                                keyboardOptions = KeyboardOptions(
                                    keyboardType = KeyboardType.Text,
                                    imeAction = ImeAction.Done,
                                ),
                                keyboardActions = KeyboardActions(
                                    onDone = { onSubmitLogin(mobile, captchaAnswer) },
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("sales-signin-captcha-input"),
                            )

                            KitButton(
                                label = strings.sendOtpButton,
                                onClick = { onSubmitLogin(mobile, captchaAnswer) },
                                loading = state.loading,
                                enabled = !state.loading,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .defaultMinSize(minHeight = 48.dp)
                                    .testTag("sales-signin-submit"),
                            )
                        }
                    }
                }

                SalesSignInStep.OTP -> {
                    KitCard(
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("sales-otp-root"),
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            Text(
                                text = strings.otpTitle,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                            )
                            Text(
                                text = strings.otpSubtitle(state.maskedMobile),
                                style = KitTheme.type.body,
                                color = colors.textSecondary,
                            )
                            KitTextField(
                                value = otpCode,
                                onValueChange = { next ->
                                    if (next.length <= 6 && next.all { it.isDigit() }) {
                                        otpCode = next
                                    }
                                },
                                label = strings.otpLabel,
                                placeholder = "000000",
                                error = state.otpError,
                                enabled = !state.loading,
                                keyboardOptions = KeyboardOptions(
                                    keyboardType = KeyboardType.NumberPassword,
                                    imeAction = ImeAction.Done,
                                ),
                                keyboardActions = KeyboardActions(
                                    onDone = { onSubmitOtp(otpCode) },
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("sales-otp-input"),
                            )

                            KitButton(
                                label = strings.verifyOtpButton,
                                onClick = { onSubmitOtp(otpCode) },
                                loading = state.loading,
                                enabled = !state.loading,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .defaultMinSize(minHeight = 48.dp)
                                    .testTag("sales-otp-submit"),
                            )

                            val sendsLeft = state.sendsLeft
                            val resendIn = state.resendInSeconds ?: 0
                            val canResend = !state.loading && resendIn <= 0 && (sendsLeft == null || sendsLeft > 0)
                            val resendLabel = when {
                                sendsLeft != null && sendsLeft <= 0 -> strings.noSendsLeft
                                resendIn > 0 -> strings.resendIn(resendIn)
                                else -> strings.resendOtpButton
                            }
                            KitButton(
                                label = resendLabel,
                                onClick = onResendOtp,
                                variant = KitButtonVariant.Secondary,
                                enabled = canResend,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .defaultMinSize(minHeight = 48.dp)
                                    .testTag("sales-otp-resend"),
                            )

                            if (sendsLeft != null && sendsLeft > 0) {
                                Text(
                                    text = strings.sendsLeft(sendsLeft),
                                    style = KitTheme.type.caption,
                                    color = colors.textSecondary,
                                    modifier = Modifier.testTag("sales-otp-sends-left"),
                                )
                            }

                            KitButton(
                                label = strings.changeNumberButton,
                                onClick = onChangeNumber,
                                variant = KitButtonVariant.Text,
                                enabled = !state.loading,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .defaultMinSize(minHeight = 48.dp)
                                    .testTag("sales-otp-change-number"),
                            )
                        }
                    }
                }

                SalesSignInStep.BINDING -> {
                    KitCard(
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("sales-binding-root"),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(20.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            CircularProgressIndicator(modifier = Modifier.size(24.dp))
                            Text(
                                text = strings.bindingDevice,
                                style = KitTheme.type.body,
                                color = colors.textPrimary,
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(8.dp))
        }
    }

    state.outcomeError?.let { error ->
        KitModalDialog(
            title = error.title,
            onDismissRequest = onDismissOutcomeError,
            confirmLabel = strings.okButton,
            onConfirm = onDismissOutcomeError,
            dismissible = true,
            modifier = Modifier.testTag("sales-signin-error-dialog"),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = error.message,
                    style = KitTheme.type.body,
                    color = colors.textPrimary,
                    modifier = Modifier.testTag("sales-signin-error-message"),
                )
                error.requestId?.let { reqId ->
                    Text(
                        text = "${strings.requestIdPrefix} $reqId",
                        style = KitTheme.type.caption,
                        color = colors.textSecondary,
                    )
                }
            }
        }
    }

    if (showDevDialog && developerPanel != null) {
        developerPanel.Content(onDismiss = { showDevDialog = false })
    }
}

internal fun decodeSalesCaptchaBitmap(dataUri: String?): ImageBitmap? {
    if (dataUri.isNullOrBlank()) return null
    if (!dataUri.contains("base64,") && dataUri.startsWith("data:")) return null
    val raw = dataUri.substringAfter("base64,", missingDelimiterValue = dataUri)
    return runCatching {
        val bytes = Base64.decode(raw, Base64.DEFAULT)
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
    }.getOrNull()
}
