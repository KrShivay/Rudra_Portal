package com.application.rdagent.aeps

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.speech.tts.TextToSpeech
import android.view.WindowManager
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.aeps.RdDeviceProfile
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.formatRupees
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitCheckbox
import dev.rd.kit.ui.components.KitDigitInput
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitStickyBottomBar
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme
import java.util.Locale

@Composable
fun AepsHomeScreen(
    state: AepsUiState,
    wallet: WalletBalance?,
    agentCode: String?,
    lang: String = "en",
    onBack: () -> Unit,
    onRetryInit: () -> Unit,
    onPerformDailyAuth: () -> Unit,
    onSelectKind: (AepsKind) -> Unit,
    onSelectBank: (String, String) -> Unit,
    onBankSearchChange: (String) -> Unit,
    onAadhaarChange: (String) -> Unit,
    onToggleAadhaarVisibility: () -> Unit,
    onMobileChange: (String) -> Unit,
    onAmountChange: (String) -> Unit,
    onQuickAmount: (Long) -> Unit,
    onConsentChange: (Boolean) -> Unit,
    onSelectDeviceProfile: (RdDeviceProfile) -> Unit,
    onContinue: () -> Unit,
    onDismissOutcome: () -> Unit,
    onOpenUpiHandoff: (Long) -> Unit,
) {
    val colors = KitTheme.colors
    val context = LocalContext.current
    var speaking by remember { mutableStateOf(false) }
    var tts by remember { mutableStateOf<TextToSpeech?>(null) }

    DisposableEffect(context) {
        onDispose {
            tts?.stop()
            tts?.shutdown()
        }
    }

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = AepsStrings.screenTitle(lang),
                onBack = onBack,
                actions = {
                    wallet?.let {
                        MaskedBalance(
                            amountPaise = it.availablePaise,
                            onRefresh = {},
                        )
                    }
                },
            )
        },
        bottomBar = {
            if (!state.loadingInit && state.initError == null) {
                KitStickyBottomBar {
                    KitButton(
                        label = if (state.kind.isMoney) "Continue" else "Continue to capture",
                        onClick = onContinue,
                        loading = state.startingIntent,
                        busyLabel = "Starting…",
                        enabled = !state.startingIntent,
                        size = KitButtonSize.Lg,
                        modifier = Modifier.fillMaxWidth().testTag("aeps-continue"),
                    )
                }
            }
        },
    ) { padding ->
        when {
            state.loadingInit -> {
                Column(
                    modifier = Modifier.fillMaxSize().padding(padding).padding(KitTheme.spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                ) {
                    KitSkeletonCard(modifier = Modifier.fillMaxWidth())
                    KitSkeletonCard(modifier = Modifier.fillMaxWidth())
                }
            }
            state.initError != null -> {
                KitErrorState(
                    title = "Unable to load AePS",
                    message = state.initError,
                    onRetry = onRetryInit,
                    modifier = Modifier.fillMaxSize().padding(padding),
                )
            }
            else -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize().padding(padding),
                    contentPadding = PaddingValues(KitTheme.spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                ) {
                    item {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = AepsStrings.dailyAuthBannerTitle(state.dailyAuthenticated, lang),
                                        style = KitTheme.type.bodyMedium,
                                        fontWeight = FontWeight.SemiBold,
                                        color = colors.textPrimary,
                                    )
                                    KitStatusPill(
                                        label = if (state.dailyAuthenticated) "Verified" else "Required",
                                        status = if (state.dailyAuthenticated) KitStatus.Success else KitStatus.Pending,
                                    )
                                }
                                if (!state.dailyAuthenticated) {
                                    state.dailyAuthError?.let { err ->
                                        KitAlertBanner(
                                            severity = KitAlertSeverity.Error,
                                            title = "Daily 2FA failed",
                                            message = err,
                                        )
                                    }
                                    KitButton(
                                        label = "Complete daily 2FA",
                                        onClick = onPerformDailyAuth,
                                        loading = state.authenticatingDaily,
                                        size = KitButtonSize.Sm,
                                        modifier = Modifier.fillMaxWidth().testTag("aeps-daily-2fa"),
                                    )
                                }
                            }
                        }
                    }

                    item {
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                        ) {
                            AepsKind.entries.forEach { k ->
                                FilterChip(
                                    selected = state.kind == k,
                                    onClick = { onSelectKind(k) },
                                    label = { Text(k.label) },
                                    modifier = Modifier.testTag("aeps-kind-${k.apiValue}"),
                                )
                            }
                        }
                    }

                    item {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                Text(
                                    text = "RD device profile",
                                    style = KitTheme.type.bodyMedium,
                                    color = colors.textPrimary,
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                                    RdDeviceProfile.entries.forEach { profile ->
                                        FilterChip(
                                            selected = state.selectedDeviceProfile == profile,
                                            onClick = { onSelectDeviceProfile(profile) },
                                            label = { Text(profile.label) },
                                            modifier = Modifier.testTag("aeps-device-${profile.apiValue}"),
                                        )
                                    }
                                }
                            }
                        }
                    }

                    item {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                Text(
                                    text = "Bank",
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                )
                                if (state.recentBanks.isNotEmpty()) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                                    ) {
                                        state.recentBanks.forEach { bank ->
                                            FilterChip(
                                                selected = state.selectedBankIin == bank.iin,
                                                onClick = { onSelectBank(bank.iin, bank.name) },
                                                label = { Text(bank.name) },
                                                modifier = Modifier.testTag("aeps-recent-bank-${bank.iin}"),
                                            )
                                        }
                                    }
                                }
                                KitTextField(
                                    value = state.bankSearchQuery,
                                    onValueChange = onBankSearchChange,
                                    label = "Search bank",
                                    placeholder = "Bank name or IIN",
                                    error = state.bankError,
                                    singleLine = true,
                                    modifier = Modifier.testTag("aeps-bank-search"),
                                )
                                val matches = state.banks
                                    .filter { b ->
                                        val q = state.bankSearchQuery.trim()
                                        q.isEmpty() || b.name.contains(q, ignoreCase = true) || b.iin.contains(q)
                                    }
                                    .take(6)
                                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                                    matches.forEach { bank ->
                                        val selected = state.selectedBankIin == bank.iin
                                        KitButton(
                                            label = "${bank.name} (${bank.iin})",
                                            onClick = { onSelectBank(bank.iin, bank.name) },
                                            variant = if (selected) KitButtonVariant.Primary else KitButtonVariant.Outline,
                                            size = KitButtonSize.Sm,
                                            modifier = Modifier.fillMaxWidth().testTag("aeps-bank-${bank.iin}"),
                                        )
                                    }
                                }
                            }
                        }
                    }

                    item {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                KitTextField(
                                    value = if (state.aadhaarRevealed) state.aadhaarInput else AepsValidation.maskedAadhaar(state.aadhaarInput).takeIf { state.aadhaarInput.isNotEmpty() }.orEmpty(),
                                    onValueChange = onAadhaarChange,
                                    label = "Customer Aadhaar",
                                    placeholder = "12-digit Aadhaar",
                                    error = state.aadhaarError,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    singleLine = true,
                                    modifier = Modifier.testTag("aeps-aadhaar"),
                                )
                                KitButton(
                                    label = if (state.aadhaarRevealed) "Mask Aadhaar" else "Show Aadhaar",
                                    onClick = onToggleAadhaarVisibility,
                                    variant = KitButtonVariant.Text,
                                    size = KitButtonSize.Sm,
                                )
                                KitTextField(
                                    value = state.mobileInput,
                                    onValueChange = onMobileChange,
                                    label = "Customer mobile",
                                    placeholder = "10-digit mobile",
                                    error = state.mobileError,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                                    singleLine = true,
                                    modifier = Modifier.testTag("aeps-mobile"),
                                )
                                if (state.kind.isMoney) {
                                    val stepPaise = state.limits?.stepForBank(state.selectedBankIin)
                                    KitTextField(
                                        value = state.amountInput,
                                        onValueChange = onAmountChange,
                                        label = "Amount (₹)",
                                        placeholder = "Enter amount",
                                        helperText = state.limits?.let {
                                            "Limits: ${formatRupees(it.minAmountPaise)} – ${formatRupees(it.maxAmountPaise)} (step ${formatRupees(stepPaise ?: it.stepPaise)})"
                                        },
                                        error = state.amountError,
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                        singleLine = true,
                                        modifier = Modifier.testTag("aeps-amount"),
                                    )
                                    Row(
                                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                                    ) {
                                        AepsValidation.QUICK_AMOUNTS_RUPEES.forEach { amt ->
                                            FilterChip(
                                                selected = state.amountInput == amt.toString(),
                                                onClick = { onQuickAmount(amt) },
                                                label = { Text("₹$amt") },
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    item {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                KitCheckbox(
                                    checked = state.consentAccepted,
                                    onCheckedChange = onConsentChange,
                                    label = AepsStrings.consentText(lang),
                                    modifier = Modifier.testTag("aeps-consent"),
                                )
                                state.consentError?.let { err ->
                                    Text(
                                        text = err,
                                        style = KitTheme.type.caption,
                                        color = colors.error,
                                    )
                                }
                                KitButton(
                                    label = if (speaking) AepsStrings.stopReadAloudLabel(lang) else AepsStrings.readAloudLabel(lang),
                                    onClick = {
                                        if (speaking) {
                                            tts?.stop()
                                            speaking = false
                                        } else {
                                            val text = AepsStrings.consentText(lang)
                                            if (tts == null) {
                                                tts = TextToSpeech(context) { status ->
                                                    if (status == TextToSpeech.SUCCESS) {
                                                        tts?.language = if (lang == "hi") Locale("hi", "IN") else Locale("en", "IN")
                                                        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "aeps-consent")
                                                    }
                                                }
                                            } else {
                                                tts?.language = if (lang == "hi") Locale("hi", "IN") else Locale("en", "IN")
                                                tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "aeps-consent")
                                            }
                                            speaking = true
                                        }
                                    },
                                    variant = KitButtonVariant.Text,
                                    size = KitButtonSize.Sm,
                                    modifier = Modifier.testTag("aeps-tts"),
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    AepsOutcomeDialogHost(
        dialog = state.outcomeDialog,
        agentCode = agentCode,
        lang = lang,
        onDismiss = onDismissOutcome,
        onOpenUpiHandoff = onOpenUpiHandoff,
    )
}

@Composable
fun AepsProofsAndCaptureScreen(
    state: AepsUiState,
    agentCode: String?,
    lang: String = "en",
    onBack: () -> Unit,
    onSendOtp: () -> Unit,
    onOtpChange: (String) -> Unit,
    onVerifyOtp: () -> Unit,
    onCaptureEkyc: () -> Unit,
    onCaptureAgentPerTxn: () -> Unit,
    onCaptureCustomer: () -> Unit,
    onSubmit: () -> Unit,
    onDismissOutcome: () -> Unit,
    onOpenUpiHandoff: (Long) -> Unit,
) {
    val colors = KitTheme.colors
    val context = LocalContext.current

    // Standing security rule: FLAG_SECURE on PID / biometric capture screens.
    DisposableEffect(context) {
        val activity = context.findActivity()
        val window = activity?.window
        val hadSecure = window != null && (window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE) != 0
        window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        onDispose {
            if (!hadSecure) {
                window?.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
            }
        }
    }

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = "Verify & capture",
                onBack = onBack,
            )
        },
        bottomBar = {
            KitStickyBottomBar {
                KitButton(
                    label = if (state.kind.isMoney) "Continue to TPIN" else "Submit enquiry",
                    onClick = onSubmit,
                    loading = state.submitting,
                    busyLabel = "Submitting…",
                    enabled = state.canSubmit,
                    size = KitButtonSize.Lg,
                    modifier = Modifier.fillMaxWidth().testTag("aeps-submit"),
                )
            }
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding),
            contentPadding = PaddingValues(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    KitKeyValueList(
                        rows = buildList {
                            add(KitKeyValueRow("Service", state.kind.label))
                            add(KitKeyValueRow("Bank", state.selectedBankName ?: state.selectedBankIin.orEmpty()))
                            add(KitKeyValueRow("Aadhaar", AepsValidation.maskedAadhaar(state.aadhaarInput)))
                            if (state.kind.isMoney) {
                                add(KitKeyValueRow("Amount", formatRupees(state.validatedAmountPaise)))
                            }
                        },
                    )
                }
            }

            val intent = state.intent
            if (intent != null && intent.customerOtpRequired) {
                item {
                    KitCard(modifier = Modifier.fillMaxWidth().testTag("aeps-otp-card")) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("Customer SMS OTP", style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                                KitStatusPill(
                                    label = if (state.otpVerified) "Verified" else "Required",
                                    status = if (state.otpVerified) KitStatus.Success else KitStatus.Pending,
                                )
                            }
                            if (!state.otpVerified) {
                                if (!state.otpSent) {
                                    KitButton(
                                        label = "Send OTP",
                                        onClick = onSendOtp,
                                        loading = state.sendingOtp,
                                        size = KitButtonSize.Md,
                                        modifier = Modifier.fillMaxWidth().testTag("aeps-send-otp"),
                                    )
                                } else {
                                    KitDigitInput(
                                        value = state.otpInput,
                                        onValueChange = onOtpChange,
                                        label = "Enter 6-digit OTP",
                                        error = state.otpError,
                                        modifier = Modifier.testTag("aeps-otp-input"),
                                    )
                                    KitButton(
                                        label = "Verify OTP",
                                        onClick = onVerifyOtp,
                                        loading = state.verifyingOtp,
                                        size = KitButtonSize.Md,
                                        modifier = Modifier.fillMaxWidth().testTag("aeps-verify-otp"),
                                    )
                                }
                            }
                        }
                    }
                }
            }

            if (intent != null && intent.ekycRequired) {
                item {
                    KitCard(modifier = Modifier.fillMaxWidth().testTag("aeps-ekyc-card")) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("Agent eKYC", style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                                KitStatusPill(
                                    label = if (state.ekycCompleted) "Verified" else "Required",
                                    status = if (state.ekycCompleted) KitStatus.Success else KitStatus.Pending,
                                )
                            }
                            state.ekycError?.let { err ->
                                KitAlertBanner(severity = KitAlertSeverity.Error, title = "eKYC failed", message = err)
                            }
                            if (!state.ekycCompleted) {
                                KitButton(
                                    label = "Capture & verify agent eKYC",
                                    onClick = onCaptureEkyc,
                                    loading = state.ekycSubmitting,
                                    size = KitButtonSize.Md,
                                    modifier = Modifier.fillMaxWidth().testTag("aeps-ekyc-capture"),
                                )
                            }
                        }
                    }
                }
            }

            if (intent != null && intent.perTxn2faRequired) {
                item {
                    KitCard(modifier = Modifier.fillMaxWidth().testTag("aeps-agent-2fa-card")) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("Per-transaction agent 2FA", style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                                KitStatusPill(
                                    label = if (state.agentCapture != null) "Captured" else "Required",
                                    status = if (state.agentCapture != null) KitStatus.Success else KitStatus.Pending,
                                )
                            }
                            state.agentCaptureError?.let { err ->
                                KitAlertBanner(severity = KitAlertSeverity.Error, title = "Agent capture failed", message = err)
                            }
                            KitButton(
                                label = if (state.agentCapture != null) "Re-capture agent finger" else "Capture agent finger",
                                onClick = onCaptureAgentPerTxn,
                                loading = state.capturingAgent,
                                variant = if (state.agentCapture != null) KitButtonVariant.Outline else KitButtonVariant.Primary,
                                size = KitButtonSize.Md,
                                modifier = Modifier.fillMaxWidth().testTag("aeps-agent-capture"),
                            )
                        }
                    }
                }
            }

            item {
                KitCard(modifier = Modifier.fillMaxWidth().testTag("aeps-customer-capture-card")) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("Customer biometric", style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                            KitStatusPill(
                                label = if (state.customerCapture != null) "Captured" else "Required",
                                status = if (state.customerCapture != null) KitStatus.Success else KitStatus.Pending,
                            )
                        }
                        state.customerCaptureError?.let { err ->
                            KitAlertBanner(severity = KitAlertSeverity.Error, title = "Customer capture failed", message = err)
                        }
                        KitButton(
                            label = if (state.customerCapture != null) "Re-capture customer finger" else "Capture customer finger (${state.selectedDeviceProfile.label})",
                            leadingIcon = Icons.Filled.Lock,
                            onClick = onCaptureCustomer,
                            loading = state.capturingCustomer,
                            variant = if (state.customerCapture != null) KitButtonVariant.Outline else KitButtonVariant.Primary,
                            size = KitButtonSize.Md,
                            modifier = Modifier.fillMaxWidth().testTag("aeps-customer-capture"),
                        )
                    }
                }
            }
        }
    }

    AepsOutcomeDialogHost(
        dialog = state.outcomeDialog,
        agentCode = agentCode,
        lang = lang,
        onDismiss = onDismissOutcome,
        onOpenUpiHandoff = onOpenUpiHandoff,
    )
}

@Composable
fun AepsPendingScreen(
    state: AepsUiState,
    agentCode: String?,
    lang: String = "en",
    onBack: () -> Unit,
    onCheckStatus: () -> Unit,
    onDismissOutcome: () -> Unit,
    onOpenUpiHandoff: (Long) -> Unit,
) {
    val colors = KitTheme.colors
    Scaffold(
        containerColor = colors.background,
        topBar = { KitTopAppBar(title = "AePS pending", onBack = onBack) },
        bottomBar = {
            KitStickyBottomBar {
                KitButton(
                    label = "Check status",
                    onClick = onCheckStatus,
                    loading = state.checkingPending,
                    enabled = state.pendingTransactionId != null && !state.checkingPending,
                    size = KitButtonSize.Lg,
                    modifier = Modifier.fillMaxWidth().testTag("aeps-pending-check"),
                )
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier.fillMaxSize().padding(padding).padding(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            KitAlertBanner(
                severity = KitAlertSeverity.Warning,
                title = "Transaction pending",
                message = state.pendingMessage ?: "Check status before retrying.",
            )
            state.pendingTransactionId?.let { id ->
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    KitKeyValueList(rows = listOf(KitKeyValueRow("Transaction ID", id)))
                }
            }
        }
    }

    AepsOutcomeDialogHost(
        dialog = state.outcomeDialog,
        agentCode = agentCode,
        lang = lang,
        onDismiss = onDismissOutcome,
        onOpenUpiHandoff = onOpenUpiHandoff,
    )
}

@Composable
private fun AepsOutcomeDialogHost(
    dialog: AepsOutcomeDialogState?,
    agentCode: String?,
    lang: String,
    onDismiss: () -> Unit,
    onOpenUpiHandoff: (Long) -> Unit,
) {
    if (dialog == null) return
    val handoffAmount = dialog.handoffAmountPaise
    if (handoffAmount != null) {
        KitModalDialog(
            title = dialog.title,
            onDismissRequest = onDismiss,
            confirmLabel = AepsStrings.handoffActionLabel(lang),
            onConfirm = { onOpenUpiHandoff(handoffAmount) },
            dismissLabel = "Close",
            onDismiss = onDismiss,
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                Text(text = dialog.message, style = KitTheme.type.body, color = KitTheme.colors.textPrimary)
                Text(
                    text = "Collect ${formatRupees(handoffAmount)} via UPI QR instead.",
                    style = KitTheme.type.small,
                    color = KitTheme.colors.textSecondary,
                )
            }
        }
    } else {
        AgentOutcomeDialog(
            status = dialog.status,
            title = dialog.title,
            message = dialog.message,
            onClose = onDismiss,
            support = SupportDetails(agentCode = agentCode, requestId = dialog.requestId),
        )
    }
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
