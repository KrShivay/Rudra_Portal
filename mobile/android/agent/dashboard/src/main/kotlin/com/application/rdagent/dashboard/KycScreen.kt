package com.application.rdagent.dashboard

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppGetAgentKycRecordResponseDocumentsItemStatus
import com.application.rdagent.common.api.generated.AppGetAgentKycResponse
import com.application.rdagent.common.api.generated.AppGetAgentKycResponseSessionStep
import com.application.rdagent.common.api.generated.AppGetAgentKycResponseStatus
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Non-blocking banner shown on Home when KYC is not verified.
 * Hidden while verified, loading, or unavailable — matching web KycBanner.tsx.
 */
@Composable
fun KycBanner(
    kyc: AppGetAgentKycResponse?,
    onOpenKyc: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (kyc == null || kyc.status == AppGetAgentKycResponseStatus.VERIFIED) return
    val strings = rememberKycStrings()
    val spacing = KitTheme.spacing
    val message = when (kyc.status) {
        AppGetAgentKycResponseStatus.NOT_STARTED -> strings.bannerNotStarted
        AppGetAgentKycResponseStatus.IN_PROGRESS -> strings.bannerInProgress
        AppGetAgentKycResponseStatus.REKYC_DUE -> strings.bannerRekycDue
        AppGetAgentKycResponseStatus.REJECTED -> {
            val detail = kyc.reason?.let { describeKycReason(it.code, it.message, strings) }
                ?: strings.bannerRejected
            val support = formatKycSupport(kyc.support, strings)
            if (support != null) "$detail $support" else detail
        }
        AppGetAgentKycResponseStatus.VERIFIED -> return
    }
    val actionLabel = if (kyc.status == AppGetAgentKycResponseStatus.IN_PROGRESS) {
        strings.bannerActionContinue
    } else {
        strings.bannerActionVerify
    }

    KitCard(modifier = modifier.fillMaxWidth().testTag("kyc-banner")) {
        Column(verticalArrangement = Arrangement.spacedBy(spacing.sm)) {
            KitAlertBanner(
                severity = KitAlertSeverity.Warning,
                message = message,
            )
            KitButton(
                label = actionLabel,
                onClick = onOpenKyc,
                variant = KitButtonVariant.Outline,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .testTag("kyc-banner-open"),
            )
        }
    }
}

@Composable
fun DashboardKycRoute(host: AgentHost) {
    val vm = remember(host) { KycViewModel(host) }
    val state by vm.state.collectAsState()
    val scope = rememberCoroutineScope()

    LaunchedEffect(vm) { vm.load() }
    LaunchedEffect(state.retryWaitSeconds, state.resendWaitSeconds) {
        if (state.retryWaitSeconds > 0 || state.resendWaitSeconds > 0) {
            delay(1_000L)
            vm.tickTimers()
        }
    }

    KycScreen(
        state = state,
        onBack = host.navigator::back,
        onRetry = { scope.launch { vm.load() } },
        onAadhaarChange = vm::updateAadhaar,
        onConsentToggle = vm::toggleConsent,
        onStartOtp = { scope.launch { vm.startOtp() } },
        onOtpChange = vm::updateOtp,
        onVerifyOtp = { scope.launch { vm.verifyOtp() } },
        onResendOtp = { scope.launch { vm.resendOtp() } },
        onCaptureFingerprint = { scope.launch { vm.captureFingerprint() } },
        onSubmitBiometric = { scope.launch { vm.submitBiometric() } },
    )
}

private fun kycBadge(status: AppGetAgentKycResponseStatus, strings: KycMessageSet): Pair<KitStatus, String> = when (status) {
    AppGetAgentKycResponseStatus.NOT_STARTED -> KitStatus.Neutral to strings.badgeNotStarted
    AppGetAgentKycResponseStatus.IN_PROGRESS -> KitStatus.Pending to strings.badgeInProgress
    AppGetAgentKycResponseStatus.VERIFIED -> KitStatus.Success to strings.badgeVerified
    AppGetAgentKycResponseStatus.REJECTED -> KitStatus.Failed to strings.badgeRejected
    AppGetAgentKycResponseStatus.REKYC_DUE -> KitStatus.Pending to strings.badgeRekycDue
}

@Composable
fun KycScreen(
    state: KycUiState,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onAadhaarChange: (String) -> Unit,
    onConsentToggle: (Boolean) -> Unit,
    onStartOtp: () -> Unit,
    onOtpChange: (String) -> Unit,
    onVerifyOtp: () -> Unit,
    onResendOtp: () -> Unit,
    onCaptureFingerprint: () -> Unit,
    onSubmitBiometric: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val strings = rememberKycStrings()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("kyc-screen"),
    ) {
        KitTopAppBar(
            title = strings.title,
            onBack = onBack,
            backContentDescription = strings.backLabel,
        )
        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .testTag("kyc-content"),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            when {
                state.loading && state.kyc == null -> {
                    item(key = "kyc-loading") {
                        KitSkeletonCard(modifier = Modifier.testTag("kyc-loading"))
                    }
                }
                state.loadError != null && state.kyc == null -> {
                    item(key = "kyc-error") {
                        KitErrorState(
                            title = strings.unavailableMessage,
                            message = state.loadError.message,
                            retryLabel = strings.retryLabel,
                            onRetry = onRetry,
                            modifier = Modifier.testTag("kyc-error"),
                        )
                    }
                }
                state.kyc != null -> {
                    val kyc = state.kyc
                    item(key = "kyc-status-card") {
                        val (tone, label) = kycBadge(kyc.status, strings)
                        KitCard(modifier = Modifier.fillMaxWidth().testTag("kyc-status-card")) {
                            Text(
                                text = strings.statusTitle,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                                modifier = Modifier.semantics { heading() },
                            )
                            Text(
                                text = strings.statusDescription,
                                style = KitTheme.type.caption,
                                color = colors.textSecondary,
                            )
                            KitStatusPill(status = tone, label = label)
                            kyc.verifiedAt?.let { verifiedAt ->
                                Text(
                                    text = strings.verifiedOnFormat.format(formatIstDateTimeSafe(verifiedAt)),
                                    style = KitTheme.type.small,
                                    color = colors.textSecondary,
                                )
                            }
                            kyc.rekycDueAt?.let { dueAt ->
                                val fmt = if (kyc.status == AppGetAgentKycResponseStatus.REKYC_DUE) {
                                    strings.rekycWasDueFormat
                                } else {
                                    strings.rekycNextDueFormat
                                }
                                Text(
                                    text = fmt.format(formatIstDateTimeSafe(dueAt)),
                                    style = KitTheme.type.small,
                                    color = colors.textSecondary,
                                )
                            }
                            kyc.reason?.let { reason ->
                                val desc = describeKycReason(reason.code, reason.message, strings)
                                val support = formatKycSupport(kyc.support, strings)
                                KitAlertBanner(
                                    severity = KitAlertSeverity.Error,
                                    message = if (support != null) "$desc $support" else desc,
                                    modifier = Modifier.testTag("kyc-reason"),
                                )
                            }
                            if (kyc.partners.size > 1) {
                                KitDivider()
                                kyc.partners.forEach { partner ->
                                    val pStatus = AppGetAgentKycResponseStatus.entries.firstOrNull {
                                        it.name == partner.status.name
                                    } ?: AppGetAgentKycResponseStatus.NOT_STARTED
                                    Text(
                                        text = "${partner.name}: ${kycBadge(pStatus, strings).second}",
                                        style = KitTheme.type.small,
                                        color = colors.textSecondary,
                                    )
                                }
                            }
                        }
                    }

                    if (kyc.status == AppGetAgentKycResponseStatus.VERIFIED) {
                        item(key = "kyc-verified") {
                            KitAlertBanner(
                                severity = KitAlertSeverity.Success,
                                message = strings.completeMessage,
                                modifier = Modifier.testTag("kyc-complete-banner"),
                            )
                        }
                    }

                    if (state.needsFlow) {
                        item(key = "kyc-flow-card") {
                            KitCard(modifier = Modifier.fillMaxWidth().testTag("kyc-flow-card")) {
                                Text(
                                    text = if (state.isRekyc) strings.flowTitleRenew else strings.flowTitleVerify,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                    modifier = Modifier.semantics { heading() },
                                )
                                Text(
                                    text = strings.flowDescription,
                                    style = KitTheme.type.caption,
                                    color = colors.textSecondary,
                                )
                                state.formError?.let { err ->
                                    KitAlertBanner(
                                        severity = KitAlertSeverity.Error,
                                        message = err,
                                        modifier = Modifier.testTag("kyc-form-error"),
                                    )
                                }
                                KitDivider()
                                val session = state.session
                                when {
                                    session == null -> {
                                        Text(
                                            text = if (state.isRekyc) strings.aadhaarPromptRekyc else strings.aadhaarPromptNew,
                                            style = KitTheme.type.small,
                                            color = colors.textSecondary,
                                        )
                                        KitTextField(
                                            value = state.aadhaarInput,
                                            onValueChange = onAadhaarChange,
                                            label = strings.aadhaarLabel,
                                            placeholder = strings.aadhaarHint,
                                            singleLine = true,
                                            error = state.aadhaarError,
                                            visualTransformation = PasswordVisualTransformation(),
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                            modifier = Modifier.fillMaxWidth().testTag("kyc-aadhaar"),
                                        )
                                        Row(
                                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(spacing.xs),
                                        ) {
                                            Checkbox(
                                                checked = state.consentAccepted,
                                                onCheckedChange = onConsentToggle,
                                                modifier = Modifier.testTag("kyc-consent"),
                                            )
                                            Text(
                                                text = strings.consentText,
                                                style = KitTheme.type.caption,
                                                color = colors.textSecondary,
                                                modifier = Modifier.weight(1f),
                                            )
                                        }
                                        state.consentError?.let { err ->
                                            Text(
                                                text = err,
                                                style = KitTheme.type.caption,
                                                color = colors.error,
                                                modifier = Modifier.testTag("kyc-consent-error"),
                                            )
                                        }
                                        val sendLabel = when {
                                            state.busy -> strings.sendingOtpLabel
                                            state.retryWaitSeconds > 0 -> strings.waitRetryFormat.format(state.retryWaitSeconds)
                                            else -> strings.sendOtpLabel
                                        }
                                        KitButton(
                                            label = sendLabel,
                                            onClick = onStartOtp,
                                            enabled = !state.busy && state.retryWaitSeconds == 0,
                                            loading = state.busy,
                                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("kyc-send-otp"),
                                        )
                                    }
                                    session.step == AppGetAgentKycResponseSessionStep.OTP -> {
                                        Text(
                                            text = strings.otpPromptFormat.format(session.aadhaarMasked),
                                            style = KitTheme.type.small,
                                            color = colors.textSecondary,
                                        )
                                        KitTextField(
                                            value = state.otpInput,
                                            onValueChange = onOtpChange,
                                            label = strings.otpLabel,
                                            singleLine = true,
                                            error = state.otpError,
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                            modifier = Modifier.fillMaxWidth().testTag("kyc-otp"),
                                        )
                                        KitButton(
                                            label = if (state.busy) strings.verifyingOtpLabel else strings.verifyOtpLabel,
                                            onClick = onVerifyOtp,
                                            enabled = !state.busy,
                                            loading = state.busy,
                                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("kyc-otp-verify"),
                                        )
                                        val resendLabel = when {
                                            session.sendsLeft <= 0L -> strings.noResendsLeft
                                            state.resendWaitSeconds > 0 -> strings.resendInFormat.format(state.resendWaitSeconds)
                                            else -> strings.resendOtpLabel
                                        }
                                        KitButton(
                                            label = resendLabel,
                                            onClick = onResendOtp,
                                            variant = KitButtonVariant.Outline,
                                            enabled = !state.busy && state.resendWaitSeconds == 0 && session.sendsLeft > 0L,
                                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("kyc-otp-resend"),
                                        )
                                        if (session.sendsLeft > 0L) {
                                            Text(
                                                text = strings.sendsLeftFormat.format(session.sendsLeft),
                                                style = KitTheme.type.caption,
                                                color = colors.textSecondary,
                                            )
                                        }
                                    }
                                    else -> {
                                        Text(
                                            text = strings.biometricPromptFormat.format(session.aadhaarMasked),
                                            style = KitTheme.type.small,
                                            color = colors.textSecondary,
                                        )
                                        if (state.captured != null) {
                                            KitAlertBanner(
                                                severity = KitAlertSeverity.Success,
                                                message = strings.capturedReady,
                                                modifier = Modifier.testTag("kyc-biometric-ready"),
                                            )
                                        }
                                        KitButton(
                                            label = if (state.capturing) strings.capturingFingerprintLabel else strings.captureFingerprintLabel,
                                            onClick = onCaptureFingerprint,
                                            variant = KitButtonVariant.Outline,
                                            enabled = !state.capturing && !state.busy,
                                            loading = state.capturing,
                                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("kyc-biometric-capture"),
                                        )
                                        KitButton(
                                            label = if (state.busy) strings.verifyingKycLabel else strings.completeKycLabel,
                                            onClick = onSubmitBiometric,
                                            enabled = state.captured != null && !state.busy && !state.capturing,
                                            loading = state.busy,
                                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("kyc-biometric-submit"),
                                        )
                                    }
                                }
                            }
                        }
                    }

                    val docs = state.record?.documents.orEmpty()
                    if (docs.isNotEmpty()) {
                        item(key = "kyc-documents") {
                            KitCard(modifier = Modifier.fillMaxWidth().testTag("kyc-documents-card")) {
                                Text(
                                    text = strings.documentsTitle,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                    modifier = Modifier.semantics { heading() },
                                )
                                KitDivider()
                                docs.forEach { doc ->
                                    val (dTone, dLabel) = when (doc.status) {
                                        AppGetAgentKycRecordResponseDocumentsItemStatus.ACCEPTED -> KitStatus.Success to strings.docStatusAccepted
                                        AppGetAgentKycRecordResponseDocumentsItemStatus.PENDING -> KitStatus.Pending to strings.docStatusPending
                                        AppGetAgentKycRecordResponseDocumentsItemStatus.REJECTED -> KitStatus.Failed to strings.docStatusRejected
                                    }
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            text = doc.label,
                                            style = KitTheme.type.bodyMedium,
                                            color = colors.textPrimary,
                                            modifier = Modifier.weight(1f),
                                        )
                                        KitStatusPill(status = dTone, label = dLabel)
                                    }
                                    if (doc.status == AppGetAgentKycRecordResponseDocumentsItemStatus.REJECTED && !doc.reason.isNullOrBlank()) {
                                        Text(
                                            text = describeKycReason(doc.reason, doc.reason, strings),
                                            style = KitTheme.type.caption,
                                            color = colors.error,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
