package com.application.rdagent.aeps

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.net.Uri
import android.speech.tts.TextToSpeech
import android.view.WindowManager
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.FilterChip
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
import com.application.rdagent.common.api.generated.AppListAepsBanksResponseItemsItem
import com.application.rdagent.common.ui.AgentAmountFieldWithPresets
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.rememberAgentStrings
import com.application.rdagent.common.ui.formatRupees
import dev.rd.kit.biometric.BiometricCaptureStep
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
import dev.rd.kit.ui.components.KitMaskedTextField
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitSearchSelect
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitStickyBottomBar
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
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
    onBankSearchChange: (String) -> Unit = {},
    onAadhaarChange: (String) -> Unit,
    onToggleAadhaarVisibility: () -> Unit = {},
    onMobileChange: (String) -> Unit,
    onAmountChange: (String) -> Unit,
    onQuickAmount: (Long) -> Unit,
    onConsentChange: (Boolean) -> Unit,
    onSelectDeviceProfile: (RdDeviceProfile) -> Unit,
    onContinue: () -> Unit,
    onDismissOutcome: () -> Unit,
    onOpenUpiHandoff: (Long) -> Unit,
    onRaiseComplaint: ((String?) -> Unit)? = null,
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
                        label = AepsStrings.continueAction(state.kind.isMoney, lang),
                        onClick = onContinue,
                        loading = state.startingIntent,
                        busyLabel = AepsStrings.startingBusyLabel(lang),
                        enabled = !state.startingIntent && (state.dailyAuthenticated || !state.kind.isMoney),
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
                    title = AepsStrings.loadErrorTitle(lang),
                    message = state.initError,
                    onRetry = onRetryInit,
                    modifier = Modifier.fillMaxSize().padding(padding),
                )
            }
            else -> {
                val formFocus = rememberKitFormFocusState("bank", "aadhaar", "mobile", "amount")
                val errorMap = remember(state.bankError, state.aadhaarError, state.mobileError, state.amountError) {
                    mapOf(
                        "bank" to state.bankError,
                        "aadhaar" to state.aadhaarError,
                        "mobile" to state.mobileError,
                        "amount" to state.amountError,
                    )
                }
                KitScrollToFirstErrorEffect(errors = errorMap, formState = formFocus)
                LazyColumn(
                    modifier = Modifier.fillMaxSize().padding(padding).testTag("aeps-home-list"),
                    contentPadding = PaddingValues(KitTheme.spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                ) {
                    item {
                        KitCard(modifier = Modifier.fillMaxWidth().testTag("aeps-daily-2fa-card")) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = if (state.dailyAuthenticated) {
                                            AepsStrings.dailyAuthBannerTitle(true, lang)
                                        } else {
                                            AepsStrings.verifyAgentTitle(lang)
                                        },
                                        style = KitTheme.type.bodyMedium,
                                        fontWeight = FontWeight.SemiBold,
                                        color = colors.textPrimary,
                                    )
                                    KitStatusPill(
                                        label = if (state.dailyAuthenticated) AepsStrings.statusVerified(lang) else AepsStrings.statusRequired(lang),
                                        status = if (state.dailyAuthenticated) KitStatus.Success else KitStatus.Pending,
                                    )
                                }
                                if (!state.dailyAuthenticated) {
                                    Text(
                                        text = AepsStrings.dailyAuthRequiredMessage(lang),
                                        style = KitTheme.type.small,
                                        color = colors.textSecondary,
                                    )
                                    state.dailyAuthError?.let { err ->
                                        KitAlertBanner(
                                            severity = KitAlertSeverity.Error,
                                            title = AepsStrings.dailyAuthFailedTitle(lang),
                                            message = err,
                                        )
                                    }
                                    BiometricCaptureStep(
                                        state = state.dailyAuthBiometricState,
                                        onCapture = onPerformDailyAuth,
                                        onInstallRd = { spec -> openPlayStore(context, spec.playStoreUrl) },
                                        testId = "aeps-daily-2fa",
                                    )
                                }
                            }
                        }
                    }

                    item {
                        KitSegmentedTabs(
                            tabs = AepsKind.entries,
                            selected = state.kind,
                            onSelect = onSelectKind,
                            tabLabel = { AepsStrings.kindLabel(it, lang) },
                            scrollable = true,
                            tabTestTag = { "aeps-kind-${it.apiValue}" },
                            modifier = Modifier.testTag("aeps-kind-tabs"),
                        )
                    }

                    item {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                Text(
                                    text = AepsStrings.rdDeviceProfileLabel(lang),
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
                        val pinnedBanks = remember(state.recentBanks, state.banks) {
                            state.recentBanks.map { recent ->
                                state.banks.find { it.iin == recent.iin }
                                    ?: AppListAepsBanksResponseItemsItem(iin = recent.iin, name = recent.name)
                            }
                        }
                        val selectedBank = remember(state.selectedBankIin, state.selectedBankName, state.banks) {
                            state.banks.find { it.iin == state.selectedBankIin }
                                ?: state.selectedBankIin?.let { iin ->
                                    state.selectedBankName?.let { name ->
                                        AppListAepsBanksResponseItemsItem(iin = iin, name = name)
                                    }
                                }
                        }
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            KitSearchSelect(
                                label = AepsStrings.bankLabel(lang),
                                options = state.banks,
                                selected = selectedBank,
                                onSelect = { bank -> onSelectBank(bank.iin, bank.name) },
                                optionLabel = { it.name },
                                optionSubtitle = { it.iin },
                                pinnedOptions = pinnedBanks,
                                recentLabel = AepsStrings.recentBanksLabel(lang),
                                placeholder = AepsStrings.selectBankPlaceholder(lang),
                                searchPlaceholder = AepsStrings.searchBankLabel(lang),
                                emptyText = AepsStrings.noMatchingBanksLabel(lang),
                                error = state.bankError,
                                modifier = Modifier.kitFormField(formFocus, "bank", focusable = false).testTag("aeps-bank-select"),
                            )
                        }
                    }

                    item {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                KitMaskedTextField(
                                    value = state.aadhaarInput,
                                    onValueChange = onAadhaarChange,
                                    label = AepsStrings.customerAadhaarLabel(lang),
                                    placeholder = AepsStrings.aadhaarPlaceholder(lang),
                                    error = state.aadhaarError,
                                    maxLength = 12,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                    modifier = Modifier.kitFormField(formFocus, "aadhaar").testTag("aeps-aadhaar"),
                                )
                                KitTextField(
                                    value = state.mobileInput,
                                    onValueChange = onMobileChange,
                                    label = AepsStrings.customerMobileLabel(lang),
                                    placeholder = AepsStrings.mobilePlaceholder(lang),
                                    error = state.mobileError,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                                    singleLine = true,
                                    modifier = Modifier.kitFormField(formFocus, "mobile").testTag("aeps-mobile"),
                                )
                                if (state.kind.isMoney) {
                                    val stepPaise = state.limits?.stepForBank(state.selectedBankIin)
                                    AgentAmountFieldWithPresets(
                                        value = state.amountInput,
                                        onValueChange = onAmountChange,
                                        label = AepsStrings.amountLabel(lang),
                                        fieldModifier = Modifier.kitFormField(formFocus, "amount").testTag("aeps-amount"),
                                        placeholder = AepsStrings.amountPlaceholder(lang),
                                        helperText = state.limits?.let {
                                            AepsStrings.amountLimitsHelper(
                                                formatRupees(it.minAmountPaise),
                                                formatRupees(it.maxAmountPaise),
                                                formatRupees(stepPaise ?: it.stepPaise),
                                                lang,
                                            )
                                        },
                                        error = state.amountError,
                                        presetsRupees = AepsValidation.QUICK_AMOUNTS_RUPEES,
                                        maxPaise = state.limits?.maxAmountPaise,
                                        onPresetSelected = onQuickAmount,
                                    )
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
        onRaiseComplaint = onRaiseComplaint,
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
    onRaiseComplaint: ((String?) -> Unit)? = null,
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
                title = AepsStrings.verifyAndCaptureTitle(lang),
                onBack = onBack,
            )
        },
        bottomBar = {
            KitStickyBottomBar {
                KitButton(
                    label = AepsStrings.submitAction(state.kind.isMoney, lang),
                    onClick = onSubmit,
                    loading = state.submitting,
                    busyLabel = AepsStrings.submittingBusyLabel(lang),
                    enabled = state.canSubmit,
                    size = KitButtonSize.Lg,
                    modifier = Modifier.fillMaxWidth().testTag("aeps-submit"),
                )
            }
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding).testTag("aeps-proofs-list"),
            contentPadding = PaddingValues(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    KitKeyValueList(
                        rows = buildList {
                            add(KitKeyValueRow(AepsStrings.serviceRowLabel(lang), AepsStrings.kindLabel(state.kind, lang)))
                            add(KitKeyValueRow(AepsStrings.bankLabel(lang), state.selectedBankName ?: state.selectedBankIin.orEmpty()))
                            add(KitKeyValueRow(AepsStrings.aadhaarRowLabel(lang), AepsValidation.maskedAadhaar(state.aadhaarInput)))
                            if (state.kind.isMoney) {
                                add(KitKeyValueRow(AepsStrings.amountRowLabel(lang), formatRupees(state.validatedAmountPaise)))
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
                                Text(AepsStrings.customerOtpTitle(lang), style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                                KitStatusPill(
                                    label = if (state.otpVerified) AepsStrings.statusVerified(lang) else AepsStrings.statusRequired(lang),
                                    status = if (state.otpVerified) KitStatus.Success else KitStatus.Pending,
                                )
                            }
                            if (!state.otpVerified) {
                                if (!state.otpSent) {
                                    KitButton(
                                        label = AepsStrings.sendOtpAction(lang),
                                        onClick = onSendOtp,
                                        loading = state.sendingOtp,
                                        size = KitButtonSize.Md,
                                        modifier = Modifier.fillMaxWidth().testTag("aeps-send-otp"),
                                    )
                                } else {
                                    KitDigitInput(
                                        value = state.otpInput,
                                        onValueChange = onOtpChange,
                                        label = AepsStrings.enterOtpLabel(lang),
                                        error = state.otpError,
                                        modifier = Modifier.testTag("aeps-otp-input"),
                                    )
                                    KitButton(
                                        label = AepsStrings.verifyOtpAction(lang),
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
                                Text(AepsStrings.agentEkycTitle(lang), style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                                KitStatusPill(
                                    label = if (state.ekycCompleted) AepsStrings.statusVerified(lang) else AepsStrings.statusRequired(lang),
                                    status = if (state.ekycCompleted) KitStatus.Success else KitStatus.Pending,
                                )
                            }
                            state.ekycError?.let { err ->
                                KitAlertBanner(severity = KitAlertSeverity.Error, title = AepsStrings.ekycFailedTitle(lang), message = err)
                            }
                            if (!state.ekycCompleted) {
                                BiometricCaptureStep(
                                    state = state.ekycBiometricState,
                                    onCapture = onCaptureEkyc,
                                    onInstallRd = { spec -> openPlayStore(context, spec.playStoreUrl) },
                                    testId = "aeps-ekyc-capture",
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
                                Text(AepsStrings.perTxnAgent2faTitle(lang), style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                                KitStatusPill(
                                    label = if (state.agentCapture != null) AepsStrings.statusCaptured(lang) else AepsStrings.statusRequired(lang),
                                    status = if (state.agentCapture != null) KitStatus.Success else KitStatus.Pending,
                                )
                            }
                            state.agentCaptureError?.let { err ->
                                KitAlertBanner(severity = KitAlertSeverity.Error, title = AepsStrings.agentCaptureFailedTitle(lang), message = err)
                            }
                            BiometricCaptureStep(
                                state = state.agentBiometricState,
                                onCapture = onCaptureAgentPerTxn,
                                onInstallRd = { spec -> openPlayStore(context, spec.playStoreUrl) },
                                testId = "aeps-agent-capture",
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
                            Text(AepsStrings.customerBiometricTitle(lang), style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                            KitStatusPill(
                                label = if (state.customerCapture != null) AepsStrings.statusCaptured(lang) else AepsStrings.statusRequired(lang),
                                status = if (state.customerCapture != null) KitStatus.Success else KitStatus.Pending,
                            )
                        }
                        state.customerCaptureError?.let { err ->
                            KitAlertBanner(severity = KitAlertSeverity.Error, title = AepsStrings.customerCaptureFailedTitle(lang), message = err)
                        }
                        BiometricCaptureStep(
                            state = state.customerBiometricState,
                            onCapture = onCaptureCustomer,
                            onInstallRd = { spec -> openPlayStore(context, spec.playStoreUrl) },
                            testId = "aeps-customer-capture",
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
        onRaiseComplaint = onRaiseComplaint,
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
    onRaiseComplaint: ((String?) -> Unit)? = null,
) {
    val colors = KitTheme.colors
    Scaffold(
        containerColor = colors.background,
        topBar = { KitTopAppBar(title = AepsStrings.pendingScreenTitle(lang), onBack = onBack) },
        bottomBar = {
            KitStickyBottomBar {
                KitButton(
                    label = AepsStrings.checkStatusAction(lang),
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
                title = AepsStrings.pendingBannerTitle(lang),
                message = state.pendingMessage ?: AepsStrings.pendingBannerFallback(lang),
            )
            state.pendingTransactionId?.let { id ->
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    KitKeyValueList(rows = listOf(KitKeyValueRow(AepsStrings.transactionIdLabel(lang), id)))
                }
                if (onRaiseComplaint != null) {
                    KitButton(
                        label = rememberAgentStrings().raiseComplaint,
                        onClick = { onRaiseComplaint(id) },
                        variant = KitButtonVariant.Outline,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("aeps-pending-raise-complaint"),
                    )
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
        onRaiseComplaint = onRaiseComplaint,
    )
}

@Composable
private fun AepsOutcomeDialogHost(
    dialog: AepsOutcomeDialogState?,
    agentCode: String?,
    lang: String,
    onDismiss: () -> Unit,
    onOpenUpiHandoff: (Long) -> Unit,
    onRaiseComplaint: ((String?) -> Unit)? = null,
) {
    if (dialog == null) return
    val handoffAmount = dialog.handoffAmountPaise
    if (handoffAmount != null) {
        KitModalDialog(
            title = dialog.title,
            onDismissRequest = onDismiss,
            confirmLabel = AepsStrings.handoffActionLabel(lang),
            onConfirm = { onOpenUpiHandoff(handoffAmount) },
            dismissLabel = AepsStrings.closeAction(lang),
            onDismiss = onDismiss,
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                Text(text = dialog.message, style = KitTheme.type.body, color = KitTheme.colors.textPrimary)
                Text(
                    text = AepsStrings.handoffMessage(formatRupees(handoffAmount), lang),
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
            onRaiseComplaint = onRaiseComplaint?.let { cb -> { cb(dialog.transactionId) } },
        )
    }
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

private fun openPlayStore(context: Context, url: String) {
    runCatching {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
    }
}
