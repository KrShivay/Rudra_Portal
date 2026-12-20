package com.application.rdagent.dashboard

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDigitInput
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.formatIstDateTime
import dev.rd.kit.ui.theme.KitTheme
import java.time.Instant
import kotlinx.coroutines.delay

@Composable
fun ProfileNetworkConsentScreen(
    state: NetworkConsentUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onToggleCreditConsent: () -> Unit,
    onOtpCodeChange: (String) -> Unit,
    onSendReversalOtp: () -> Unit,
    onVerifyReversalOtp: () -> Unit,
    onWithdrawReversal: () -> Unit,
    onCancelOtp: () -> Unit,
    onPollDelivery: suspend () -> Unit,
    onDismissDialogError: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val dashStrings = rememberDashboardStrings()
    val strings = rememberNetworkConsentStrings()
    val context = LocalContext.current

    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(state.otpOpen, state.challenge, state.retryAtMs) {
        nowMs = System.currentTimeMillis()
        while (state.otpOpen && (state.challenge != null || state.retryAtMs > nowMs)) {
            delay(1000L)
            nowMs = System.currentTimeMillis()
        }
    }

    LaunchedEffect(state.otpOpen, state.challenge?.challengeId, state.deliveryFailedMessage) {
        val ch = state.challenge
        if (state.otpOpen && ch != null && state.deliveryFailedMessage == null) {
            while (System.currentTimeMillis() < ch.expiresAtMs) {
                onPollDelivery()
                delay(2000L)
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("network-consent"),
    ) {
        KitTopAppBar(
            title = strings.title,
            onBack = onBack,
            backContentDescription = dashStrings.backLabel,
        )

        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.lg),
        ) {
            when {
                state.loading && state.consent == null -> {
                    item(key = "loading") { KitSkeletonCard() }
                }
                state.loadError != null && state.consent == null -> {
                    item(key = "error") {
                        KitErrorState(
                            title = strings.creditUnavailable,
                            message = state.loadError.message,
                            retryLabel = dashStrings.retryLabel,
                            onRetry = onRetry,
                            modifier = Modifier.testTag("network-consent-error"),
                        )
                    }
                }
                state.consent != null -> {
                    val consent = state.consent
                    val managerId = consent.managerId

                    item(key = "credit-consent") {
                        KitCard(
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("network-credit-consent"),
                        ) {
                            Text(
                                text = strings.creditTitle,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                            )
                            if (managerId == null) {
                                Text(
                                    text = strings.noDistributor,
                                    style = KitTheme.type.body,
                                    color = colors.textSecondary,
                                )
                            } else {
                                Text(
                                    text = consent.terms,
                                    style = KitTheme.type.body,
                                    color = colors.textPrimary,
                                )
                                val updatedSuffix = consent.updatedAt?.let { iso ->
                                    runCatching { Instant.parse(iso).toEpochMilli() }.getOrNull()
                                }?.let { " · ${formatIstDateTime(it)}" }.orEmpty()
                                Text(
                                    text = (if (consent.accepted) strings.creditAcceptedState else strings.creditNotAcceptedState) + updatedSuffix,
                                    style = KitTheme.type.small,
                                    color = colors.textSecondary,
                                )
                                KitButton(
                                    label = if (consent.accepted) strings.withdrawCredit else strings.acceptCredit,
                                    onClick = onToggleCreditConsent,
                                    variant = KitButtonVariant.Outline,
                                    loading = state.savingCredit,
                                    enabled = !state.loading,
                                    modifier = Modifier.testTag("network-credit-consent-toggle"),
                                )
                                state.creditError?.let { err ->
                                    KitAlertBanner(
                                        severity = KitAlertSeverity.Error,
                                        message = err,
                                        modifier = Modifier.testTag("network-credit-consent-error"),
                                    )
                                }
                                state.creditFeedback?.let { fb ->
                                    KitAlertBanner(
                                        severity = KitAlertSeverity.Success,
                                        message = if (fb == "accepted") strings.creditAcceptedToast else strings.creditWithdrawnToast,
                                        modifier = Modifier.testTag("network-credit-consent-updated"),
                                    )
                                }
                            }
                        }
                    }

                    if (managerId != null) {
                        val reversal = consent.reversal
                        val challenge = state.challenge
                        val expirySeconds = challenge?.let { ((it.expiresAtMs - nowMs) / 1000L).coerceAtLeast(0L).toInt() } ?: 0
                        val cooldownUntil = maxOf(state.retryAtMs, challenge?.resendAtMs ?: 0L)
                        val cooldownSeconds = ((cooldownUntil - nowMs) / 1000L).coerceAtLeast(0L).toInt()
                        val busy = state.issuingOtp || state.savingReversal
                        val limitReached = state.inlineOtpErrorCode == "OTP_LIMIT_REACHED"
                        val canResend = !busy && cooldownSeconds == 0 && !(expirySeconds > 0 && challenge?.sendsLeft == 0L)
                        val canVerify = challenge != null &&
                            expirySeconds > 0 &&
                            state.otpCode.length == 6 &&
                            !busy &&
                            !limitReached &&
                            state.attemptsLeft != 0L &&
                            state.inlineOtpErrorCode != "OTP_EXPIRED" &&
                            state.deliveryFailedMessage == null

                        item(key = "reversal-consent") {
                            KitCard(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("network-reversal-consent"),
                            ) {
                                Text(
                                    text = strings.reversalTitle,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                )
                                Text(
                                    text = if (reversal.termsVersion == "reversal-1") strings.reversalTermsV1 else reversal.terms,
                                    style = KitTheme.type.body,
                                    color = colors.textPrimary,
                                )
                                Text(
                                    text = if (reversal.accepted) strings.reversalAccepted else strings.reversalAwaiting,
                                    style = KitTheme.type.small,
                                    color = colors.textSecondary,
                                    modifier = Modifier.testTag("network-reversal-consent-state"),
                                )

                                if (state.otpOpen && !reversal.accepted) {
                                    Column(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .testTag("network-reversal-consent-otp"),
                                        verticalArrangement = Arrangement.spacedBy(spacing.sm),
                                    ) {
                                        if (challenge != null) {
                                            Text(
                                                text = strings.otpInstruction,
                                                style = KitTheme.type.small,
                                                color = colors.textPrimary,
                                            )
                                            KitDigitInput(
                                                value = state.otpCode,
                                                onValueChange = onOtpCodeChange,
                                                length = 6,
                                                label = strings.otpLabel,
                                                error = if (state.inlineOtpErrorCode == "OTP_INVALID") state.inlineOtpErrorMessage else null,
                                                enabled = !busy && expirySeconds > 0 && state.deliveryFailedMessage == null && state.attemptsLeft != 0L && !limitReached,
                                                modifier = Modifier.testTag("network-reversal-consent-code"),
                                            )
                                            state.attemptsLeft?.let { left ->
                                                Text(
                                                    text = strings.attemptsLeftLabel(left),
                                                    style = KitTheme.type.caption,
                                                    color = colors.textSecondary,
                                                    modifier = Modifier.testTag("network-reversal-consent-attempts"),
                                                )
                                            }
                                            Text(
                                                text = strings.sendsLeftLabel(challenge.sendsLeft),
                                                style = KitTheme.type.caption,
                                                color = colors.textSecondary,
                                                modifier = Modifier.testTag("network-reversal-consent-resends"),
                                            )
                                            if (expirySeconds == 0) {
                                                KitAlertBanner(
                                                    severity = KitAlertSeverity.Warning,
                                                    message = strings.otpExpired,
                                                    modifier = Modifier.testTag("network-reversal-consent-expired"),
                                                )
                                            }
                                        }

                                        val inlineBanner = state.deliveryFailedMessage
                                            ?: state.inlineOtpErrorMessage?.takeIf {
                                                state.inlineOtpErrorCode in setOf("OTP_LIMIT_REACHED", "OTP_EXPIRED", "OTP_RESEND_COOLDOWN")
                                            }
                                        if (inlineBanner != null) {
                                            KitAlertBanner(
                                                severity = KitAlertSeverity.Warning,
                                                message = inlineBanner,
                                                modifier = Modifier.testTag("network-reversal-consent-error"),
                                            )
                                        }

                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.spacedBy(spacing.sm),
                                        ) {
                                            if (challenge != null) {
                                                KitButton(
                                                    label = strings.verifyOtp,
                                                    onClick = onVerifyReversalOtp,
                                                    enabled = canVerify,
                                                    loading = state.savingReversal,
                                                    size = KitButtonSize.Sm,
                                                    modifier = Modifier.testTag("network-reversal-consent-verify"),
                                                )
                                            }
                                            KitButton(
                                                label = if (cooldownSeconds > 0) strings.cooldownLabel(cooldownSeconds) else strings.resendOtp,
                                                onClick = onSendReversalOtp,
                                                variant = KitButtonVariant.Outline,
                                                enabled = canResend,
                                                loading = state.issuingOtp,
                                                size = KitButtonSize.Sm,
                                                modifier = Modifier.testTag("network-reversal-consent-resend"),
                                            )
                                            KitButton(
                                                label = strings.cancel,
                                                onClick = onCancelOtp,
                                                variant = KitButtonVariant.Text,
                                                enabled = !busy,
                                                size = KitButtonSize.Sm,
                                                modifier = Modifier.testTag("network-reversal-consent-cancel"),
                                            )
                                        }
                                    }
                                } else {
                                    KitButton(
                                        label = if (reversal.accepted) strings.withdrawReversal else strings.acceptReversal,
                                        onClick = {
                                            if (reversal.accepted) {
                                                onWithdrawReversal()
                                            } else {
                                                onSendReversalOtp()
                                            }
                                        },
                                        variant = KitButtonVariant.Outline,
                                        loading = busy,
                                        enabled = !busy,
                                        modifier = Modifier.testTag(
                                            if (reversal.accepted) "network-reversal-consent-withdraw" else "network-reversal-consent-accept",
                                        ),
                                    )
                                }

                                state.reversalStatusMessage?.let { status ->
                                    KitAlertBanner(
                                        severity = KitAlertSeverity.Success,
                                        message = if (status == "accepted") strings.reversalAccepted else strings.reversalWithdrawn,
                                        modifier = Modifier.testTag("network-reversal-consent-updated"),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    state.dialogError?.let { err ->
        AgentOutcomeDialog(
            status = ReceiptStatus.FAILED,
            title = strings.reversalTitle,
            message = err.message,
            closeLabel = dashStrings.closeLabel,
            onClose = onDismissDialogError,
            support = SupportDetails(
                agentCode = agentCode,
                requestId = err.requestId,
            ),
            onCopySupport = { text ->
                val cm = context.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as? android.content.ClipboardManager
                cm?.setPrimaryClip(android.content.ClipData.newPlainText("support", text))
            },
        )
    }
}
