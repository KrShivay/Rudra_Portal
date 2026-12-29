package com.application.rdagent.dmt

import android.content.Intent
import android.net.Uri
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
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetDmtConfigResponseRequiredSenderFieldsItem
import com.application.rdagent.common.api.generated.AppListDmtBanksResponseItemsItem
import com.application.rdagent.common.api.generated.AppListDmtBeneficiariesResponseItemsItem
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.formatRupees
import com.application.rdagent.common.ui.rememberAgentStrings
import dev.rd.kit.biometric.BiometricCaptureStep
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitCheckbox
import dev.rd.kit.ui.components.KitDigitInput
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitResendTimer
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitStepperHeader
import dev.rd.kit.ui.components.KitStickyBottomBar
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.delay

@Composable
fun DmtSenderScreen(
    state: DmtUiState,
    wallet: WalletBalance?,
    agentCode: String?,
    onBack: () -> Unit,
    onMobileChange: (String) -> Unit,
    onLookupSender: () -> Unit,
    onClearSender: () -> Unit,
    onRegisterNameChange: (String) -> Unit,
    onRegisterAddressChange: (String) -> Unit = {},
    onRegisterDobChange: (String) -> Unit = {},
    onRegisterPincodeChange: (String) -> Unit = {},
    onRegisterSender: () -> Unit,
    onRegisterOtpChange: (String) -> Unit,
    onVerifySenderOtp: () -> Unit,
    onOpenKyc: (Boolean) -> Unit,
    onSelectKycTab: (DmtKycTab) -> Unit,
    onKycAadhaarChange: (String) -> Unit,
    onKycConsentChange: (Boolean) -> Unit,
    onStartKycOtp: () -> Unit,
    onKycOtpChange: (String) -> Unit,
    onVerifyKycOtp: () -> Unit,
    onResetKycOtp: () -> Unit,
    onCaptureKycBiometric: () -> Unit = {},
    onSubmitKycBiometric: () -> Unit = {},
    onContinueToBeneficiaries: () -> Unit,
    onResumePending: () -> Unit,
    onDismissOutcome: () -> Unit,
    onSelectTab: (DmtHomeTab) -> Unit = {},
    onRefreshToday: () -> Unit = {},
    onLoadMoreToday: () -> Unit = {},
    onOpenTodayReceipt: (String) -> Unit = {},
) {
    val dmtStrings = rememberDmtStrings()
    val colors = KitTheme.colors
    val senderActive = state.sender?.status == DmtSenderStatus.ACTIVE
    val today = state.homeTab == DmtHomeTab.TODAY

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = dmtStrings.moneyTransferTitle,
                onBack = onBack,
            )
        },
        bottomBar = {
            if (senderActive && !state.showKyc && !today) {
                KitStickyBottomBar {
                    KitButton(
                        label = dmtStrings.nextBeneficiary,
                        onClick = onContinueToBeneficiaries,
                        size = KitButtonSize.Lg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("dmt-sender-next"),
                    )
                }
            }
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("dmt-sender-list"),
            contentPadding = PaddingValues(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            item {
                KitSegmentedTabs(
                    tabs = DmtHomeTab.entries,
                    selected = state.homeTab,
                    onSelect = onSelectTab,
                    tabLabel = {
                        when (it) {
                            DmtHomeTab.TRANSFER -> dmtStrings.tabTransfer
                            DmtHomeTab.TODAY -> dmtStrings.tabToday
                        }
                    },
                    tabTestTag = { "dmt-tab-${it.name.lowercase()}" },
                    modifier = Modifier.testTag("dmt-tabs"),
                )
            }

            if (today) {
                todayTransfers(state, dmtStrings, onRefreshToday, onLoadMoreToday, onOpenTodayReceipt)
                return@LazyColumn
            }

            item {
                KitStepperHeader(
                    stageLabel = dmtStrings.stageSender,
                    currentStep = 1,
                    totalSteps = 4,
                    upNext = dmtStrings.stageBeneficiary,
                    stepCountLabel = rememberAgentStrings().stepProgressFormat(1, 4),
                )
            }

            if (state.availablePendingRecord != null) {
                item {
                    KitAlertBanner(
                        severity = KitAlertSeverity.Warning,
                        title = dmtStrings.pendingTransferFound,
                        message = dmtStrings.pendingBannerMessage,
                        actionLabel = dmtStrings.checkStatus,
                        onAction = onResumePending,
                    )
                }
            }

            if (wallet != null) {
                item {
                    MaskedBalance(
                        amountPaise = wallet.availablePaise,
                        onRefresh = {},
                        label = dmtStrings.availableBalanceLabel,
                        textStyle = KitTheme.type.small,
                    )
                }
            }

            when {
                state.lookedUpMobile == null -> {
                    item {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md)) {
                                KitTextField(
                                    value = state.mobileInput,
                                    onValueChange = onMobileChange,
                                    label = dmtStrings.customerMobileLabel,
                                    placeholder = dmtStrings.customerMobilePlaceholder,
                                    helperText = dmtStrings.senderMobileHelper,
                                    error = state.mobileError,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    singleLine = true,
                                    modifier = Modifier.testTag("dmt-mobile-input"),
                                )
                                KitButton(
                                    label = dmtStrings.lookupAction,
                                    onClick = onLookupSender,
                                    size = KitButtonSize.Lg,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("dmt-lookup-button"),
                                )
                            }
                        }
                    }
                }
                state.lookingUpSender -> {
                    item {
                        KitSkeletonCard(modifier = Modifier.fillMaxWidth())
                    }
                }
                senderActive && state.sender != null -> {
                    if (state.showKyc) {
                        item {
                            KycPanelSection(
                                state = state,
                                onSelectTab = onSelectKycTab,
                                onAadhaarChange = onKycAadhaarChange,
                                onConsentChange = onKycConsentChange,
                                onStartOtp = onStartKycOtp,
                                onOtpChange = onKycOtpChange,
                                onVerifyOtp = onVerifyKycOtp,
                                onResetOtp = onResetKycOtp,
                                onCaptureBiometric = onCaptureKycBiometric,
                                onSubmitBiometric = onSubmitKycBiometric,
                                onBackToSender = { onOpenKyc(false) },
                            )
                        }
                    } else {
                        item {
                            SenderCardSection(
                                sender = state.sender,
                                onChangeMobile = onClearSender,
                                onOpenKyc = { onOpenKyc(true) },
                            )
                        }
                    }
                }
                state.senderNotFound || state.sender?.status == DmtSenderStatus.OTP_PENDING -> {
                    item {
                        SenderRegistrationSection(
                            mobile = state.lookedUpMobile,
                            state = state,
                            onNameChange = onRegisterNameChange,
                            onAddressChange = onRegisterAddressChange,
                            onDobChange = onRegisterDobChange,
                            onPincodeChange = onRegisterPincodeChange,
                            onRegister = onRegisterSender,
                            onOtpChange = onRegisterOtpChange,
                            onVerifyOtp = onVerifySenderOtp,
                            onChangeMobile = onClearSender,
                        )
                    }
                }
                state.senderLookupError != null -> {
                    item {
                        KitErrorState(
                            title = dmtStrings.senderUnavailableTitle,
                            message = state.senderLookupError,
                            retryLabel = dmtStrings.retryLabel,
                            onRetry = onLookupSender,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    item {
                        KitButton(
                            label = dmtStrings.changeMobileNumber,
                            onClick = onClearSender,
                            variant = KitButtonVariant.Secondary,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        }
    }

    state.outcomeDialog?.let { dialog ->
        AgentOutcomeDialog(
            status = dialog.status,
            title = dialog.title,
            message = dialog.message,
            onClose = onDismissOutcome,
            support = SupportDetails(agentCode = agentCode, requestId = dialog.requestId),
        )
    }
}

private fun LazyListScope.todayTransfers(
    state: DmtUiState,
    strings: DmtMessageSet,
    onRefresh: () -> Unit,
    onLoadMore: () -> Unit,
    onOpenReceipt: (String) -> Unit,
) {
    item {
        KitButton(
            label = strings.refreshLabel,
            onClick = onRefresh,
            enabled = !state.todayLoading,
            variant = KitButtonVariant.Outline,
            size = KitButtonSize.Sm,
            leadingIcon = Icons.Filled.Refresh,
            modifier = Modifier.testTag("dmt-today-refresh"),
        )
    }
    items(state.todayItems, key = { it.id }) { item ->
        KitCard(modifier = Modifier.fillMaxWidth().testTag("dmt-today-row-${item.id}")) {
            Text(
                text = formatRupees(item.amount),
                style = KitTheme.type.sectionTitle,
                color = KitTheme.colors.textPrimary,
            )
            KitStatusPill(status = KitStatus.Success, label = strings.statusSuccess)
            Text(
                text = listOfNotNull(formatIstDateTime(item.createdAt), item.partnerRef?.takeIf { it.isNotBlank() })
                    .joinToString(" · "),
                style = KitTheme.type.caption,
                color = KitTheme.colors.textSecondary,
            )
            KitButton(
                label = strings.invoiceLabel,
                onClick = { onOpenReceipt(item.id) },
                variant = KitButtonVariant.Text,
                size = KitButtonSize.Sm,
                modifier = Modifier.testTag("dmt-today-invoice-${item.id}"),
            )
        }
    }
    when {
        state.todayLoading -> item { KitSkeletonCard(modifier = Modifier.testTag("dmt-today-loading")) }
        state.todayError != null -> item {
            KitErrorState(
                title = strings.todayUnavailableTitle,
                message = state.todayError,
                retryLabel = strings.retryLabel,
                onRetry = onRefresh,
                modifier = Modifier.testTag("dmt-today-error"),
            )
        }
        state.todayItems.isEmpty() -> item {
            KitEmptyState(
                title = strings.todayEmptyTitle,
                description = strings.todayEmptyDesc,
                actionLabel = strings.refreshLabel,
                onAction = onRefresh,
                modifier = Modifier.testTag("dmt-today-empty"),
            )
        }
        state.todayNextCursor != null -> item {
            KitButton(
                label = strings.loadMoreLabel,
                onClick = onLoadMore,
                variant = KitButtonVariant.Outline,
                modifier = Modifier.fillMaxWidth().testTag("dmt-today-more"),
            )
        }
    }
}

@Composable
private fun SenderCardSection(
    sender: DmtSender,
    onChangeMobile: () -> Unit,
    onOpenKyc: () -> Unit,
) {
    val dmtStrings = rememberDmtStrings()
    val colors = KitTheme.colors
    KitCard(modifier = Modifier.fillMaxWidth().testTag("dmt-sender-card")) {
        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
            Text(
                text = sender.name,
                style = KitTheme.type.sectionTitle,
                color = colors.textPrimary,
            )
            Text(
                text = maskedNumber(sender.mobile),
                style = KitTheme.type.body,
                color = colors.textSecondary,
            )
            Row(
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                KitStatusPill(status = KitStatus.Success, label = dmtStrings.activeStatus)
                KitStatusPill(
                    status = if (sender.kyc == DmtKycStatus.VERIFIED) KitStatus.Success else KitStatus.Pending,
                    label = if (sender.kyc == DmtKycStatus.VERIFIED) dmtStrings.kycVerified else dmtStrings.kycPending,
                )
            }
            HorizontalDivider(color = colors.border)
            SenderLimitMeter(
                monthlyPaise = sender.monthlyLimitPaise,
                usedPaise = sender.usedLimitPaise,
                availablePaise = sender.availableLimitPaise,
            )
            Row(
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                modifier = Modifier.fillMaxWidth(),
            ) {
                KitButton(
                    label = dmtStrings.changeMobile,
                    onClick = onChangeMobile,
                    variant = KitButtonVariant.Secondary,
                    modifier = Modifier.weight(1f),
                )
                if (sender.kyc == DmtKycStatus.NONE) {
                    KitButton(
                        label = dmtStrings.completeKyc,
                        onClick = onOpenKyc,
                        variant = KitButtonVariant.Primary,
                        modifier = Modifier.weight(1f).testTag("dmt-open-kyc"),
                    )
                }
            }
        }
    }
}

@Composable
fun SenderLimitMeter(
    monthlyPaise: Long,
    usedPaise: Long,
    availablePaise: Long,
    thisTransferPaise: Long = 0L,
) {
    val dmtStrings = rememberDmtStrings()
    val colors = KitTheme.colors
    val progress = if (monthlyPaise > 0L) {
        ((usedPaise + thisTransferPaise).toFloat() / monthlyPaise.toFloat()).coerceIn(0f, 1f)
    } else {
        0f
    }
    val leftAfter = (availablePaise - thisTransferPaise).coerceAtLeast(0L)

    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = dmtStrings.monthlyLimitLabel,
                style = KitTheme.type.small,
                color = colors.textPrimary,
            )
            Text(
                text = formatRupees(monthlyPaise),
                style = KitTheme.type.small,
                color = colors.textPrimary,
            )
        }
        LinearProgressIndicator(
            progress = { progress },
            modifier = Modifier.fillMaxWidth().height(8.dp),
            color = colors.primary,
            trackColor = colors.surfaceSubtle,
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = dmtStrings.usedAmount(formatRupees(usedPaise)),
                style = KitTheme.type.caption,
                color = colors.textSecondary,
            )
            if (thisTransferPaise > 0L) {
                Text(
                    text = dmtStrings.thisAmount(formatRupees(thisTransferPaise)),
                    style = KitTheme.type.caption,
                    color = colors.textSecondary,
                )
            }
            Text(
                text = dmtStrings.availableAmount(formatRupees(leftAfter)),
                style = KitTheme.type.caption,
                color = colors.textSecondary,
            )
        }
    }
}

@Composable
private fun SenderRegistrationSection(
    mobile: String,
    state: DmtUiState,
    onNameChange: (String) -> Unit,
    onAddressChange: (String) -> Unit,
    onDobChange: (String) -> Unit,
    onPincodeChange: (String) -> Unit,
    onRegister: () -> Unit,
    onOtpChange: (String) -> Unit,
    onVerifyOtp: () -> Unit,
    onChangeMobile: () -> Unit,
) {
    val dmtStrings = rememberDmtStrings()
    val colors = KitTheme.colors
    val resendSeconds = rememberResendSeconds(state.registerOtpIssuedAt, 30)

    KitCard(modifier = Modifier.fillMaxWidth().testTag("dmt-sender-register-card")) {
        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md)) {
            Text(
                text = if (state.registerOtpRef != null) dmtStrings.verifyMobileTitle else dmtStrings.registerSenderTitle,
                style = KitTheme.type.sectionTitle,
                color = colors.textPrimary,
            )
            if (state.registerOtpRef == null) {
                Text(
                    text = dmtStrings.noSenderFound(mobile),
                    style = KitTheme.type.body,
                    color = colors.textSecondary,
                )
                KitTextField(
                    value = state.registerName,
                    onValueChange = onNameChange,
                    label = dmtStrings.customerNameLabel,
                    placeholder = dmtStrings.customerNamePlaceholder,
                    error = state.registerNameError,
                    singleLine = true,
                    modifier = Modifier.testTag("dmt-register-name"),
                )
                val requiredFields = state.dmtConfig?.requiredSenderFields.orEmpty().toSet()
                if (AppGetDmtConfigResponseRequiredSenderFieldsItem.ADDRESS in requiredFields || state.registerAddressError != null) {
                    KitTextField(
                        value = state.registerAddress,
                        onValueChange = onAddressChange,
                        label = dmtStrings.addressLabel,
                        placeholder = dmtStrings.addressPlaceholder,
                        error = state.registerAddressError,
                        singleLine = true,
                        modifier = Modifier.testTag("dmt-register-address"),
                    )
                }
                if (AppGetDmtConfigResponseRequiredSenderFieldsItem.DATE_OF_BIRTH in requiredFields || state.registerDobError != null) {
                    KitTextField(
                        value = state.registerDob,
                        onValueChange = onDobChange,
                        label = dmtStrings.dobLabel,
                        placeholder = dmtStrings.dobPlaceholder,
                        error = state.registerDobError,
                        singleLine = true,
                        modifier = Modifier.testTag("dmt-register-dob"),
                    )
                }
                if (AppGetDmtConfigResponseRequiredSenderFieldsItem.PINCODE in requiredFields || state.registerPincodeError != null) {
                    KitTextField(
                        value = state.registerPincode,
                        onValueChange = onPincodeChange,
                        label = dmtStrings.pincodeLabel,
                        placeholder = dmtStrings.pincodePlaceholder,
                        error = state.registerPincodeError,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier.testTag("dmt-register-pincode"),
                    )
                }
                KitButton(
                    label = dmtStrings.registerAndSendOtp,
                    onClick = onRegister,
                    loading = state.registeringSender,
                    busyLabel = dmtStrings.sendingOtp,
                    size = KitButtonSize.Lg,
                    modifier = Modifier.fillMaxWidth().testTag("dmt-register-submit"),
                )
            } else {
                Text(
                    text = dmtStrings.senderOtpSent(mobile),
                    style = KitTheme.type.body,
                    color = colors.textSecondary,
                )
                KitDigitInput(
                    value = state.registerOtp,
                    onValueChange = onOtpChange,
                    label = dmtStrings.customerOtpLabel,
                    error = state.registerOtpError,
                    enabled = !state.verifyingSenderOtp && !state.registeringSender,
                    modifier = Modifier.testTag("dmt-register-otp"),
                )
                KitResendTimer(
                    resendInSeconds = resendSeconds,
                    sendsLeft = (DmtValidation.MAX_OTP_SENDS - state.registerSends).coerceAtLeast(0),
                    onResend = onRegister,
                    enabled = !state.verifyingSenderOtp && !state.registeringSender,
                )
                KitButton(
                    label = dmtStrings.verifyOtp,
                    onClick = onVerifyOtp,
                    loading = state.verifyingSenderOtp,
                    busyLabel = dmtStrings.verifyingLabel,
                    size = KitButtonSize.Lg,
                    modifier = Modifier.fillMaxWidth().testTag("dmt-register-verify-otp"),
                )
            }
            KitButton(
                label = dmtStrings.changeMobileNumber,
                onClick = onChangeMobile,
                variant = KitButtonVariant.Text,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun KycPanelSection(
    state: DmtUiState,
    onSelectTab: (DmtKycTab) -> Unit,
    onAadhaarChange: (String) -> Unit,
    onConsentChange: (Boolean) -> Unit,
    onStartOtp: () -> Unit,
    onOtpChange: (String) -> Unit,
    onVerifyOtp: () -> Unit,
    onResetOtp: () -> Unit,
    onCaptureBiometric: () -> Unit,
    onSubmitBiometric: () -> Unit,
    onBackToSender: () -> Unit,
) {
    val dmtStrings = rememberDmtStrings()
    val colors = KitTheme.colors
    val context = LocalContext.current
    val resendSeconds = rememberResendSeconds(state.kycOtpIssuedAt, 30)

    KitCard(modifier = Modifier.fillMaxWidth().testTag("dmt-kyc-panel")) {
        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md)) {
            Text(
                text = dmtStrings.completeAadhaarKyc,
                style = KitTheme.type.sectionTitle,
                color = colors.textPrimary,
            )
            Text(
                text = dmtStrings.kycLimitHint,
                style = KitTheme.type.small,
                color = colors.textSecondary,
            )
            KitSegmentedTabs(
                tabs = DmtKycTab.entries,
                selected = state.kycTab,
                onSelect = onSelectTab,
                tabLabel = { dmtStrings.kycTabLabel(it) },
                tabTestTag = { "dmt-kyc-tab-${it.name.lowercase()}" },
            )

            when (state.kycTab) {
                DmtKycTab.OTP -> {
                    if (state.kycRef == null) {
                        if (state.kycSends > 0) {
                            Text(
                                text = dmtStrings.aadhaarAgainHint,
                                style = KitTheme.type.small,
                                color = colors.textSecondary,
                            )
                        }
                        KitTextField(
                            value = state.kycAadhaar,
                            onValueChange = onAadhaarChange,
                            label = dmtStrings.aadhaarNumberLabel,
                            placeholder = dmtStrings.aadhaarPlaceholder,
                            error = state.kycAadhaarError,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            singleLine = true,
                            modifier = Modifier.testTag("dmt-kyc-aadhaar"),
                        )
                        KitCheckbox(
                            checked = state.kycConsent,
                            onCheckedChange = onConsentChange,
                            label = dmtStrings.kycConsent,
                            modifier = Modifier.testTag("dmt-kyc-consent"),
                        )
                        if (state.kycConsentError != null) {
                            Text(
                                text = state.kycConsentError,
                                style = KitTheme.type.caption,
                                color = colors.error,
                            )
                        }
                        KitButton(
                            label = dmtStrings.sendAadhaarOtp,
                            onClick = onStartOtp,
                            loading = state.startingKycOtp,
                            busyLabel = dmtStrings.sendingOtp,
                            enabled = state.kycSends < DmtValidation.MAX_OTP_SENDS,
                            size = KitButtonSize.Lg,
                            modifier = Modifier.fillMaxWidth().testTag("dmt-kyc-send-otp"),
                        )
                    } else {
                        Text(
                            text = dmtStrings.aadhaarOtpSentHint,
                            style = KitTheme.type.body,
                            color = colors.textSecondary,
                        )
                        KitDigitInput(
                            value = state.kycOtp,
                            onValueChange = onOtpChange,
                            label = dmtStrings.aadhaarOtpLabel,
                            error = state.kycOtpError,
                            enabled = !state.verifyingKycOtp,
                            modifier = Modifier.testTag("dmt-kyc-otp"),
                        )
                        KitResendTimer(
                            resendInSeconds = resendSeconds,
                            sendsLeft = (DmtValidation.MAX_OTP_SENDS - state.kycSends).coerceAtLeast(0),
                            onResend = onResetOtp,
                            enabled = !state.verifyingKycOtp,
                        )
                        KitButton(
                            label = dmtStrings.verifyEkyc,
                            onClick = onVerifyOtp,
                            loading = state.verifyingKycOtp,
                            busyLabel = dmtStrings.verifyingLabel,
                            size = KitButtonSize.Lg,
                            modifier = Modifier.fillMaxWidth().testTag("dmt-kyc-verify-otp"),
                        )
                    }
                }
                DmtKycTab.FINGERPRINT -> {
                    KitTextField(
                        value = state.kycAadhaar,
                        onValueChange = onAadhaarChange,
                        label = dmtStrings.aadhaarNumberLabel,
                        placeholder = dmtStrings.aadhaarPlaceholder,
                        error = state.kycAadhaarError,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier.testTag("dmt-kyc-aadhaar"),
                    )
                    KitCheckbox(
                        checked = state.kycConsent,
                        onCheckedChange = onConsentChange,
                        label = dmtStrings.kycConsent,
                        modifier = Modifier.testTag("dmt-kyc-consent"),
                    )
                    if (state.kycConsentError != null) {
                        Text(
                            text = state.kycConsentError,
                            style = KitTheme.type.caption,
                            color = colors.error,
                        )
                    }
                    BiometricCaptureStep(
                        state = state.kycBiometricState,
                        onCapture = onCaptureBiometric,
                        onInstallRd = { spec ->
                            runCatching {
                                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(spec.playStoreUrl)))
                            }
                        },
                        testId = "dmt-kyc-biometric",
                    )
                    if (state.kycBiometricError != null) {
                        Text(
                            text = state.kycBiometricError,
                            style = KitTheme.type.caption,
                            color = colors.error,
                        )
                    }
                    KitButton(
                        label = dmtStrings.verifyEkyc,
                        onClick = onSubmitBiometric,
                        loading = state.submittingKycBiometric,
                        busyLabel = dmtStrings.verifyingLabel,
                        size = KitButtonSize.Lg,
                        modifier = Modifier.fillMaxWidth().testTag("dmt-kyc-submit-biometric"),
                    )
                }
            }

            KitButton(
                label = dmtStrings.backToSender,
                onClick = onBackToSender,
                variant = KitButtonVariant.Text,
                modifier = Modifier.fillMaxWidth().testTag("dmt-kyc-back"),
            )
        }
    }
}

@Composable
fun DmtBeneficiariesScreen(
    state: DmtUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onRetryBeneficiaries: () -> Unit,
    onSearchChange: (String) -> Unit,
    onSelectBeneficiary: (AppListDmtBeneficiariesResponseItemsItem) -> Unit,
    onOpenAddBeneficiary: () -> Unit,
    onVerifyExisting: (AppListDmtBeneficiariesResponseItemsItem) -> Unit,
    onRequestDelete: (AppListDmtBeneficiariesResponseItemsItem) -> Unit,
    onConfirmDelete: () -> Unit,
    onCancelDelete: () -> Unit,
    onContinueToAmount: () -> Unit,
    onAddNameChange: (String) -> Unit,
    onAddAccountChange: (String) -> Unit,
    onAddConfirmAccountChange: (String) -> Unit,
    onAddIfscChange: (String) -> Unit,
    onBankSearchChange: (String) -> Unit = {},
    onSelectBank: (AppListDmtBanksResponseItemsItem) -> Unit = {},
    onRetryIfsc: () -> Unit,
    onAddDirectly: () -> Unit,
    onVerifyAndAdd: () -> Unit,
    onCloseAdd: () -> Unit,
    onRetryVerifyQuote: () -> Unit,
    onSubmitVerify: () -> Unit,
    onSaveVerifiedDraft: (Boolean) -> Unit,
    onCloseVerify: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val dmtStrings = rememberDmtStrings()
    val colors = KitTheme.colors

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = dmtStrings.selectBeneficiaryTitle,
                onBack = onBack,
            )
        },
        bottomBar = {
            KitStickyBottomBar {
                KitButton(
                    label = dmtStrings.nextAmount,
                    onClick = onContinueToAmount,
                    size = KitButtonSize.Lg,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("dmt-beneficiary-next"),
                )
            }
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("dmt-beneficiaries-list"),
            contentPadding = PaddingValues(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            item {
                KitStepperHeader(
                    stageLabel = dmtStrings.stageBeneficiary,
                    currentStep = 2,
                    totalSteps = 4,
                    upNext = dmtStrings.stageAmount,
                    stepCountLabel = rememberAgentStrings().stepProgressFormat(2, 4),
                )
            }

            state.sender?.let { sender ->
                item {
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = sender.name,
                                    style = KitTheme.type.bodyMedium,
                                    color = colors.textPrimary,
                                )
                                Text(
                                    text = "${maskedNumber(sender.mobile)} · ${dmtStrings.availableAmount(formatRupees(sender.availableLimitPaise))}",
                                    style = KitTheme.type.caption,
                                    color = colors.textSecondary,
                                )
                            }
                            KitButton(
                                label = dmtStrings.change,
                                onClick = onBack,
                                variant = KitButtonVariant.Text,
                                size = KitButtonSize.Sm,
                            )
                        }
                    }
                }
            }

            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    KitTextField(
                        value = state.beneficiarySearch,
                        onValueChange = onSearchChange,
                        label = dmtStrings.searchBeneficiariesLabel,
                        placeholder = dmtStrings.searchBeneficiariesPlaceholder,
                        leadingIcon = {
                            Icon(Icons.Filled.Search, contentDescription = null)
                        },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                    KitButton(
                        label = dmtStrings.addButton,
                        leadingIcon = Icons.Filled.Add,
                        onClick = onOpenAddBeneficiary,
                        variant = KitButtonVariant.Secondary,
                        modifier = Modifier.testTag("dmt-add-beneficiary-btn"),
                    )
                }
            }

            if (state.beneficiaryError != null) {
                item {
                    KitAlertBanner(
                        severity = KitAlertSeverity.Error,
                        title = dmtStrings.beneficiaryRequiredTitle,
                        message = state.beneficiaryError,
                    )
                }
            }

            when {
                state.loadingBeneficiaries -> {
                    items(3) {
                        KitSkeletonCard(modifier = Modifier.fillMaxWidth())
                    }
                }
                state.beneficiariesError != null && state.beneficiaries.isEmpty() -> {
                    item {
                        KitErrorState(
                            title = dmtStrings.beneficiariesUnavailableTitle,
                            message = state.beneficiariesError,
                            retryLabel = dmtStrings.retryLabel,
                            onRetry = onRetryBeneficiaries,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
                state.filteredBeneficiaries.isEmpty() -> {
                    item {
                        KitEmptyState(
                            icon = Icons.Filled.Person,
                            title = if (state.beneficiaries.isEmpty()) dmtStrings.noBeneficiariesTitle else dmtStrings.noMatchingBeneficiariesTitle,
                            description = dmtStrings.beneficiariesEmptyDesc,
                            actionLabel = dmtStrings.addBeneficiaryTitle,
                            onAction = onOpenAddBeneficiary,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
                else -> {
                    items(state.filteredBeneficiaries, key = { it.id }) { item ->
                        BeneficiaryRowCard(
                            item = item,
                            account = state.accountDisplay(item),
                            selected = item.id == state.selectedBeneficiaryId,
                            onSelect = { onSelectBeneficiary(item) },
                            onVerify = { onVerifyExisting(item) },
                            onDelete = { onRequestDelete(item) },
                        )
                    }
                }
            }
        }
    }

    if (state.showAddBeneficiary) {
        AddBeneficiaryDialog(
            state = state,
            onNameChange = onAddNameChange,
            onAccountChange = onAddAccountChange,
            onConfirmAccountChange = onAddConfirmAccountChange,
            onIfscChange = onAddIfscChange,
            onBankSearchChange = onBankSearchChange,
            onSelectBank = onSelectBank,
            onRetryIfsc = onRetryIfsc,
            onVerifyAndAdd = onVerifyAndAdd,
            onAdd = onAddDirectly,
            onDismiss = onCloseAdd,
        )
    }

    state.verifyDialog?.let { dialog ->
        VerifyBeneficiaryDialog(
            dialog = dialog,
            onRetryQuote = onRetryVerifyQuote,
            onStartVerify = onSubmitVerify,
            onSaveVerifiedDraft = onSaveVerifiedDraft,
            onClose = onCloseVerify,
        )
    }

    state.deletingBeneficiary?.let { deleting ->
        KitModalDialog(
            title = dmtStrings.deleteBeneficiaryTitle,
            onDismissRequest = onCancelDelete,
            confirmLabel = if (state.deletingInProgress) dmtStrings.deletingLabel else dmtStrings.deleteBeneficiaryTitle,
            onConfirm = onConfirmDelete,
            dismissLabel = dmtStrings.keepLabel,
            onDismiss = onCancelDelete,
            dismissible = !state.deletingInProgress,
        ) {
            Text(
                text = dmtStrings.deleteQuestion(deleting.name, state.accountDisplay(deleting)),
                style = KitTheme.type.body,
                color = colors.textPrimary,
            )
        }
    }

    state.outcomeDialog?.let { dialog ->
        AgentOutcomeDialog(
            status = dialog.status,
            title = dialog.title,
            message = dialog.message,
            onClose = onDismissOutcome,
            support = SupportDetails(agentCode = agentCode, requestId = dialog.requestId),
        )
    }
}

@Composable
private fun BeneficiaryRowCard(
    item: AppListDmtBeneficiariesResponseItemsItem,
    account: String,
    selected: Boolean,
    onSelect: () -> Unit,
    onVerify: () -> Unit,
    onDelete: () -> Unit,
) {
    val dmtStrings = rememberDmtStrings()
    val colors = KitTheme.colors
    KitCard(
        onClick = onSelect,
        modifier = Modifier
            .fillMaxWidth()
            .testTag("dmt-bene-${item.id}"),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                RadioButton(
                    selected = selected,
                    onClick = onSelect,
                    modifier = Modifier.semantics { contentDescription = item.name },
                )
                Column(modifier = Modifier.weight(1f)) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = item.name,
                            style = KitTheme.type.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = colors.textPrimary,
                        )
                        KitStatusPill(
                            status = if (item.verified) KitStatus.Success else KitStatus.Neutral,
                            label = if (item.verified) dmtStrings.verifiedPill else dmtStrings.notVerifiedPill,
                        )
                    }
                    Text(
                        text = "${item.bankName} · $account · ${item.ifsc}",
                        style = KitTheme.type.small,
                        color = colors.textSecondary,
                    )
                    if (!item.verifiedName.isNullOrBlank()) {
                        Text(
                            text = dmtStrings.accountHolder(item.verifiedName.orEmpty()),
                            style = KitTheme.type.caption,
                            color = colors.textSecondary,
                        )
                    }
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (!item.verified) {
                    KitButton(
                        label = dmtStrings.verifyAccount,
                        onClick = onVerify,
                        variant = KitButtonVariant.Text,
                        size = KitButtonSize.Sm,
                        modifier = Modifier.testTag("dmt-verify-${item.id}"),
                    )
                }
                KitButton(
                    label = dmtStrings.deleteButton,
                    leadingIcon = Icons.Filled.Delete,
                    onClick = onDelete,
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                    modifier = Modifier.testTag("dmt-delete-${item.id}"),
                )
            }
        }
    }
}

@Composable
private fun AddBeneficiaryDialog(
    state: DmtUiState,
    onNameChange: (String) -> Unit,
    onAccountChange: (String) -> Unit,
    onConfirmAccountChange: (String) -> Unit,
    onIfscChange: (String) -> Unit,
    onBankSearchChange: (String) -> Unit,
    onSelectBank: (AppListDmtBanksResponseItemsItem) -> Unit,
    onRetryIfsc: () -> Unit,
    onVerifyAndAdd: () -> Unit,
    onAdd: () -> Unit,
    onDismiss: () -> Unit,
) {
    val dmtStrings = rememberDmtStrings()
    val colors = KitTheme.colors
    val ifscHelper = when {
        state.ifscNotFound -> dmtStrings.ifscNotFound
        state.ifscLookup != null -> "${state.ifscLookup.bank}, ${state.ifscLookup.branch}"
        state.ifscLoading -> dmtStrings.ifscChecking
        else -> dmtStrings.ifscHelper
    }

    val formFocus = rememberKitFormFocusState("name", "accountNumber", "confirmAccountNumber", "ifsc")
    val errorMap = remember(state.addFieldErrors) {
        mapOf(
            "name" to state.addFieldErrors.name,
            "accountNumber" to state.addFieldErrors.accountNumber,
            "confirmAccountNumber" to state.addFieldErrors.confirmAccountNumber,
            "ifsc" to state.addFieldErrors.ifsc,
        )
    }
    KitScrollToFirstErrorEffect(errors = errorMap, formState = formFocus)
    Dialog(onDismissRequest = { if (!state.addingBeneficiary) onDismiss() }) {
        KitCard(modifier = Modifier.fillMaxWidth().testTag("dmt-add-beneficiary-dialog")) {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                Text(
                    text = dmtStrings.addBeneficiaryTitle,
                    style = KitTheme.type.sectionTitle,
                    color = colors.textPrimary,
                )
                KitTextField(
                    value = state.addName,
                    onValueChange = onNameChange,
                    label = dmtStrings.beneficiaryNameLabel,
                    error = state.addFieldErrors.name,
                    singleLine = true,
                    modifier = Modifier.kitFormField(formFocus, "name").testTag("dmt-add-name"),
                )
                KitTextField(
                    value = state.addAccount,
                    onValueChange = onAccountChange,
                    label = dmtStrings.accountNumberLabel,
                    error = state.addFieldErrors.accountNumber,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    singleLine = true,
                    modifier = Modifier.kitFormField(formFocus, "accountNumber").testTag("dmt-add-account"),
                )
                KitTextField(
                    value = state.addConfirmAccount,
                    onValueChange = onConfirmAccountChange,
                    label = dmtStrings.confirmAccountNumberLabel,
                    error = state.addFieldErrors.confirmAccountNumber,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    singleLine = true,
                    modifier = Modifier.kitFormField(formFocus, "confirmAccountNumber").testTag("dmt-add-confirm-account"),
                )
                if (state.banks.isNotEmpty()) {
                    KitTextField(
                        value = state.bankSearchQuery,
                        onValueChange = onBankSearchChange,
                        label = dmtStrings.pickBankOptionalLabel,
                        placeholder = dmtStrings.pickBankPlaceholder,
                        singleLine = true,
                        modifier = Modifier.testTag("dmt-bank-search"),
                    )
                    val matchingBanks = state.banks
                        .filter { bank ->
                            val q = state.bankSearchQuery.trim()
                            q.isEmpty() ||
                                bank.name.contains(q, ignoreCase = true) ||
                                bank.ifscPrefix.contains(q, ignoreCase = true)
                        }
                        .take(5)
                    if (matchingBanks.isNotEmpty()) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                            matchingBanks.forEach { bank ->
                                val selected = state.selectedBank?.ifscPrefix == bank.ifscPrefix
                                KitButton(
                                    label = "${bank.name} (${bank.ifscPrefix})",
                                    onClick = { onSelectBank(bank) },
                                    variant = if (selected) KitButtonVariant.Primary else KitButtonVariant.Outline,
                                    size = KitButtonSize.Sm,
                                    modifier = Modifier.fillMaxWidth().testTag("dmt-bank-option-${bank.ifscPrefix}"),
                                )
                            }
                        }
                    }
                }
                KitTextField(
                    value = state.addIfsc,
                    onValueChange = onIfscChange,
                    label = dmtStrings.ifscLabel,
                    helperText = if (state.addFieldErrors.ifsc == null && !state.ifscNotFound) ifscHelper else null,
                    error = state.addFieldErrors.ifsc ?: if (state.ifscNotFound) dmtStrings.ifscNotFound else null,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                    singleLine = true,
                    modifier = Modifier.kitFormField(formFocus, "ifsc").testTag("dmt-add-ifsc"),
                )
                if (state.ifscError != null) {
                    KitButton(
                        label = dmtStrings.retryIfscLookup,
                        leadingIcon = Icons.Filled.Refresh,
                        onClick = onRetryIfsc,
                        variant = KitButtonVariant.Text,
                        size = KitButtonSize.Sm,
                    )
                }
                Spacer(modifier = Modifier.height(KitTheme.spacing.xs))
                KitButton(
                    label = dmtStrings.verifyAndAdd,
                    onClick = onVerifyAndAdd,
                    enabled = !state.addingBeneficiary,
                    size = KitButtonSize.Md,
                    modifier = Modifier.fillMaxWidth().testTag("dmt-verify-and-add-btn"),
                )
                KitButton(
                    label = dmtStrings.addButton,
                    onClick = onAdd,
                    loading = state.addingBeneficiary,
                    variant = KitButtonVariant.Secondary,
                    size = KitButtonSize.Md,
                    modifier = Modifier.fillMaxWidth().testTag("dmt-add-only-btn"),
                )
                KitButton(
                    label = dmtStrings.cancel,
                    onClick = onDismiss,
                    enabled = !state.addingBeneficiary,
                    variant = KitButtonVariant.Text,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
private fun VerifyBeneficiaryDialog(
    dialog: DmtVerifyDialogState,
    onRetryQuote: () -> Unit,
    onStartVerify: () -> Unit,
    onSaveVerifiedDraft: (Boolean) -> Unit,
    onClose: () -> Unit,
) {
    val dmtStrings = rememberDmtStrings()
    val colors = KitTheme.colors
    Dialog(onDismissRequest = { if (!dialog.submitting && !dialog.savingBeneficiary) onClose() }) {
        KitCard(modifier = Modifier.fillMaxWidth().testTag("dmt-verify-dialog")) {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                Text(
                    text = if (dialog.isDraft) dmtStrings.verifyAndAdd else dmtStrings.verifyAccount,
                    style = KitTheme.type.sectionTitle,
                    color = colors.textPrimary,
                )
                Text(
                    text = "${dialog.bankName} · ${dialog.draft?.accountNumber ?: dialog.existingBeneficiary?.accountMasked.orEmpty()} · ${dialog.ifsc}",
                    style = KitTheme.type.small,
                    color = colors.textSecondary,
                )

                when (dialog.outcomeStatus) {
                    null -> {
                        when {
                            dialog.quoteLoading -> {
                                Text(
                                    text = dmtStrings.gettingFee,
                                    style = KitTheme.type.body,
                                    color = colors.textSecondary,
                                )
                            }
                            dialog.quoteError != null -> {
                                Text(
                                    text = dialog.quoteError,
                                    style = KitTheme.type.body,
                                    color = colors.error,
                                )
                                KitButton(
                                    label = dmtStrings.retryFeeQuote,
                                    onClick = onRetryQuote,
                                    variant = KitButtonVariant.Secondary,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                            dialog.quote != null -> {
                                val feeLabel = formatRupees(dialog.quote.fee)
                                Text(
                                    text = if (dialog.isDraft) {
                                        dmtStrings.draftFeeNotice(feeLabel)
                                    } else {
                                        dmtStrings.verifyFeeNotice(feeLabel)
                                    },
                                    style = KitTheme.type.body,
                                    color = colors.textPrimary,
                                )
                                KitButton(
                                    label = dmtStrings.continueToTpin,
                                    onClick = onStartVerify,
                                    loading = dialog.submitting,
                                    busyLabel = dmtStrings.verifyingLabel,
                                    modifier = Modifier.fillMaxWidth().testTag("dmt-verify-continue-tpin"),
                                )
                            }
                        }
                        KitButton(
                            label = dmtStrings.cancel,
                            onClick = onClose,
                            enabled = !dialog.submitting,
                            variant = KitButtonVariant.Text,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    ReceiptStatus.SUCCESS -> {
                        val vName = dialog.verifiedName ?: dialog.existingBeneficiary?.verifiedName
                        val differs = !vName.isNullOrBlank() && !DmtValidation.sameName(dialog.name, vName)
                        val headlineColor = if (differs) colors.warning else colors.success
                        Row(
                            modifier = Modifier.testTag("dmt-verify-result"),
                            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(
                                if (differs) Icons.Filled.Warning else Icons.Filled.CheckCircle,
                                contentDescription = null,
                                tint = headlineColor,
                            )
                            Text(
                                text = if (differs) dmtStrings.nameDiffersTitle else dmtStrings.verificationSuccessful,
                                style = KitTheme.type.bodyMedium,
                                color = headlineColor,
                            )
                        }
                        if (!vName.isNullOrBlank()) {
                            KitKeyValueList(
                                rows = listOf(
                                    KitKeyValueRow(dmtStrings.enteredNameLabel, dialog.name),
                                    KitKeyValueRow(dmtStrings.bankHolderLabel, vName),
                                ),
                                modifier = Modifier.testTag("dmt-verify-names"),
                            )
                        }
                        if (dialog.isDraft && dialog.draft != null) {
                            KitKeyValueList(
                                rows = listOfNotNull(
                                    KitKeyValueRow(dmtStrings.enteredNameLabel, dialog.draft.name).takeIf { vName.isNullOrBlank() },
                                    KitKeyValueRow(dmtStrings.accountNumberLabel, dialog.draft.accountNumber),
                                    KitKeyValueRow(dmtStrings.ifscLabel, dialog.draft.ifsc),
                                    KitKeyValueRow(dmtStrings.bankLabel, dialog.draft.bankName),
                                ),
                            )
                            if (dialog.verificationRef != null) {
                                KitButton(
                                    label = dmtStrings.addBeneficiaryTitle,
                                    onClick = { onSaveVerifiedDraft(true) },
                                    loading = dialog.savingBeneficiary,
                                    modifier = Modifier.fillMaxWidth().testTag("dmt-verify-save-btn"),
                                )
                            }
                            KitButton(
                                label = dmtStrings.cancel,
                                onClick = onClose,
                                enabled = !dialog.savingBeneficiary,
                                variant = KitButtonVariant.Text,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        } else {
                            KitButton(
                                label = dmtStrings.done,
                                onClick = onClose,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                    ReceiptStatus.PENDING, ReceiptStatus.FAILED -> {
                        Text(
                            text = dialog.outcomeMessage ?: dmtStrings.verificationIncomplete,
                            style = KitTheme.type.body,
                            color = colors.textPrimary,
                        )
                        if (dialog.isDraft && dialog.outcomeStatus == ReceiptStatus.FAILED) {
                            KitButton(
                                label = dmtStrings.addWithoutVerifying,
                                onClick = { onSaveVerifiedDraft(false) },
                                loading = dialog.savingBeneficiary,
                                variant = KitButtonVariant.Secondary,
                                modifier = Modifier.fillMaxWidth().testTag("dmt-add-without-verify"),
                            )
                        }
                        KitButton(
                            label = dmtStrings.closeLabel,
                            onClick = onClose,
                            enabled = !dialog.savingBeneficiary,
                            variant = KitButtonVariant.Text,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun rememberResendSeconds(issuedAtMillis: Long, windowSeconds: Int): Int? {
    if (issuedAtMillis <= 0L) return null
    var remaining by remember(issuedAtMillis) {
        mutableIntStateOf(
            ((issuedAtMillis + windowSeconds * 1000L - System.currentTimeMillis()) / 1000L)
                .toInt()
                .coerceAtLeast(0),
        )
    }
    LaunchedEffect(issuedAtMillis) {
        while (remaining > 0) {
            delay(1000L)
            remaining = ((issuedAtMillis + windowSeconds * 1000L - System.currentTimeMillis()) / 1000L)
                .toInt()
                .coerceAtLeast(0)
        }
    }
    return if (remaining > 0) remaining else null
}
