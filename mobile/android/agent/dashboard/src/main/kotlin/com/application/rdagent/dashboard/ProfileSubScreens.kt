package com.application.rdagent.dashboard

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import dev.rd.kit.ui.components.KitDigitInput
import dev.rd.kit.ui.components.KitMaskedTextField
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.application.rdagent.common.BiometricState
import com.application.rdagent.common.api.generated.AppGetCommissionPlanResponseItemsItemSlabsItemKind
import com.application.rdagent.common.api.generated.AppGetIibfCertificateResponseStatus
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponseDocumentsItemDocument
import com.application.rdagent.common.api.generated.AppListDeviceBookingsResponseItemsItemModelKind
import com.application.rdagent.common.api.generated.AppListDeviceBookingsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListDeviceCatalogueResponseItemsItemKind
import com.application.rdagent.common.api.generated.AppListDeviceSubscriptionsResponseItemsItemStatus
import com.application.rdagent.common.legal.LegalDocument
import com.application.rdagent.common.legal.LegalDocumentScreen
import com.application.rdagent.common.ui.ReceiptScreen as CommonReceiptScreen
import com.application.rdagent.common.ui.createReceiptImageUri
import com.application.rdagent.common.ui.formatRupees
import com.application.rdagent.common.ui.shareReceipt
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSelect
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitSwitch
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
import dev.rd.kit.ui.theme.KitTheme

private fun copySupportText(context: Context, text: String) {
    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    cm.setPrimaryClip(ClipData.newPlainText("support", text))
}

@Composable
fun ProfileDetailsScreen(
    state: ProfileUiState,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberDashboardStrings()
    val securityStrings = rememberSecurityChangeStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-details-screen"),
    ) {
        KitTopAppBar(
            title = strings.myDetailsTitle,
            onBack = onBack,
            backContentDescription = strings.backLabel,
        )
        when {
            state.loading && state.details == null -> {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                ) {
                    repeat(2) { KitSkeletonCard() }
                }
            }
            state.error != null && state.details == null -> {
                KitErrorState(
                    title = strings.errorTitle,
                    message = state.error.message,
                    retryLabel = strings.retryLabel,
                    onRetry = onRefresh,
                    modifier = Modifier.padding(spacing.lg),
                )
            }
            else -> {
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                    contentPadding = PaddingValues(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.lg),
                ) {
                    state.details?.let { details ->
                        item(key = "details-card") {
                            KitCard(modifier = Modifier.fillMaxWidth().testTag("profile-details-card")) {
                                Text(
                                    text = strings.detailsSection,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                    modifier = Modifier.semantics { heading() },
                                )
                                KitDivider()
                                val addr = details.address
                                val rows = buildList {
                                    add(KitKeyValueRow(strings.ownerNameLabel, details.ownerName))
                                    details.businessName?.let { add(KitKeyValueRow(strings.businessNameLabel, it)) }
                                    details.email?.let { add(KitKeyValueRow(strings.emailLabel, it)) }
                                    add(KitKeyValueRow(strings.mobileLabel, "XXXXXX${details.mobileLast4}"))
                                    if (addr != null) {
                                        val fullAddress = listOfNotNull(addr.line1, addr.line2, addr.postOffice)
                                            .filter { it.isNotBlank() }
                                            .joinToString(", ")
                                        add(KitKeyValueRow(strings.addressLabel, fullAddress))
                                        add(KitKeyValueRow(strings.pinCodeLabel, addr.pinCode))
                                        add(KitKeyValueRow(strings.districtLabel, addr.district))
                                        add(KitKeyValueRow(strings.stateLabel, addr.state))
                                    }
                                    details.updatedAt?.let {
                                        add(KitKeyValueRow(strings.lastUpdatedLabel, formatIstDateTimeSafe(it)))
                                    }
                                }
                                KitKeyValueList(rows = rows)
                            }
                        }
                    }
                    state.profile?.entitlements?.takeIf { it.isNotEmpty() }?.let { list ->
                        item(key = "services-card") {
                            KitCard(modifier = Modifier.fillMaxWidth()) {
                                Text(
                                    text = strings.servicesEnabledLabel,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                    modifier = Modifier.semantics { heading() },
                                )
                                KitDivider()
                                Text(
                                    text = list.joinToString(", ") { DashboardServiceLabels.label(it, lang) },
                                    style = KitTheme.type.body,
                                    color = colors.textPrimary,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ProfileSecurityScreen(
    state: ProfileUiState,
    biometricState: BiometricState?,
    onSetBiometricEnabled: (Boolean) -> Unit,
    onBack: () -> Unit,
    onOpenChangePassword: () -> Unit = {},
    onOpenChangeTpin: () -> Unit = {},
) {
    val colors = KitTheme.colors
    val strings = rememberDashboardStrings()
    val securityStrings = rememberSecurityChangeStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-security-screen"),
    ) {
        KitTopAppBar(
            title = strings.securityTitle,
            onBack = onBack,
            backContentDescription = strings.backLabel,
        )
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.lg),
        ) {
            item(key = "security-factors") {
                KitCard(modifier = Modifier.fillMaxWidth().testTag("profile-security-card")) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(spacing.xs),
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Lock,
                            contentDescription = null,
                            tint = colors.primary,
                            modifier = Modifier.size(18.dp),
                        )
                        Text(
                            text = strings.securitySection,
                            style = KitTheme.type.sectionTitle,
                            color = colors.textPrimary,
                            modifier = Modifier.semantics { heading() },
                        )
                    }
                    KitDivider()
                    state.profile?.let { profile ->
                        KitKeyValueList(
                            rows = listOf(
                                KitKeyValueRow(
                                    strings.pinLabel,
                                    if (profile.factors.pinSet) "Set" else "Not set",
                                ),
                                KitKeyValueRow(
                                    strings.tpinLabel,
                                    if (profile.factors.tpinSet) "Set" else "Not set",
                                ),
                                KitKeyValueRow(
                                    strings.tpinChangedLabel,
                                    formatIstDateTimeSafe(profile.factors.tpinChangedAt),
                                ),
                                KitKeyValueRow(
                                    strings.moneyCooldownLabel,
                                    profile.moneyBlockedUntil?.let { "Until ${formatIstDateTimeSafe(it)}" } ?: "None",
                                ),
                            ),
                        )
                        KitDivider()
                    }
                    if (biometricState?.available == true) {
                        KitSwitch(
                            checked = biometricState.enabled,
                            onCheckedChange = onSetBiometricEnabled,
                            enabled = !state.biometricBusy && !state.signingOut,
                            label = strings.biometricLabel,
                            description = strings.biometricUpdating.takeIf { state.biometricBusy },
                            modifier = Modifier.testTag("profile-biometric-row"),
                        )
                        KitDivider()
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = strings.forgotPinTitle,
                            style = KitTheme.type.bodyMedium,
                            color = colors.textPrimary,
                        )
                        Text(
                            text = strings.forgotPinHelp,
                            style = KitTheme.type.caption,
                            color = colors.textSecondary,
                        )
                    }
                    KitDivider()
                    SecurityActionRow(
                        title = securityStrings.changePasswordTitle,
                        subtitle = securityStrings.changePasswordSubtitle,
                        onClick = onOpenChangePassword,
                        modifier = Modifier.testTag("profile-security-change-password"),
                    )
                    KitDivider()
                    val tpinSet = state.profile?.factors?.tpinSet ?: true
                    SecurityActionRow(
                        title = if (tpinSet) securityStrings.changeTpinTitle else securityStrings.setupTpinTitle,
                        subtitle = if (tpinSet) securityStrings.changeTpinSubtitle else securityStrings.setupTpinSubtitle,
                        onClick = onOpenChangeTpin,
                        modifier = Modifier.testTag("profile-security-change-tpin"),
                    )
                }
            }
        }
    }
}

@Composable
private fun SecurityActionRow(
    title: String,
    subtitle: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(vertical = spacing.xs),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = title,
                style = KitTheme.type.bodyMedium,
                color = colors.textPrimary,
            )
            Text(
                text = subtitle,
                style = KitTheme.type.caption,
                color = colors.textSecondary,
            )
        }
        Icon(
            imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
            contentDescription = null,
            tint = colors.textSecondary,
        )
    }
}

@Composable
fun ProfileChangePasswordScreen(
    state: SecurityChangeUiState,
    agentCode: String? = null,
    onSubmit: (currentPassword: String, newPassword: String, confirmPassword: String) -> Unit,
    onClearErrors: () -> Unit = {},
    onDismissOutcome: () -> Unit = {},
    onSuccessDone: () -> Unit = {},
    onBack: () -> Unit,
) {
    val colors = KitTheme.colors
    val dashStrings = rememberDashboardStrings()
    val strings = rememberSecurityChangeStrings()
    val spacing = KitTheme.spacing
    var currentPassword by remember { mutableStateOf("") }
    var newPassword by remember { mutableStateOf("") }
    var confirmPassword by remember { mutableStateOf("") }

    val submit = {
        onSubmit(currentPassword, newPassword, confirmPassword)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("change-password-screen"),
    ) {
        KitTopAppBar(
            title = strings.changePasswordTitle,
            onBack = onBack,
            backContentDescription = dashStrings.backLabel,
        )
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.lg),
        ) {
            item(key = "change-password-form") {
                val formFocus = rememberKitFormFocusState("currentPassword", "newPassword", "confirmPassword")
                val errorMap = remember(state.currentPasswordError, state.newPasswordError, state.confirmPasswordError) {
                    mapOf(
                        "currentPassword" to state.currentPasswordError,
                        "newPassword" to state.newPasswordError,
                        "confirmPassword" to state.confirmPasswordError,
                    )
                }
                KitScrollToFirstErrorEffect(errors = errorMap, formState = formFocus)
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = strings.changePasswordHelp,
                        style = KitTheme.type.caption,
                        color = colors.textSecondary,
                    )
                    KitMaskedTextField(
                        value = currentPassword,
                        onValueChange = {
                            currentPassword = it
                            onClearErrors()
                        },
                        label = strings.currentPasswordLabel,
                        error = state.currentPasswordError,
                        enabled = !state.busy,
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Password,
                            imeAction = ImeAction.Next,
                        ),
                        modifier = Modifier.fillMaxWidth().kitFormField(formFocus, "currentPassword").testTag("change-password-current-input"),
                    )
                    KitMaskedTextField(
                        value = newPassword,
                        onValueChange = {
                            newPassword = it
                            onClearErrors()
                        },
                        label = strings.newPasswordLabel,
                        error = state.newPasswordError,
                        enabled = !state.busy,
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Password,
                            imeAction = ImeAction.Next,
                        ),
                        modifier = Modifier.fillMaxWidth().kitFormField(formFocus, "newPassword").testTag("change-password-new-input"),
                    )
                    KitMaskedTextField(
                        value = confirmPassword,
                        onValueChange = {
                            confirmPassword = it
                            onClearErrors()
                        },
                        label = strings.confirmPasswordLabel,
                        error = state.confirmPasswordError,
                        enabled = !state.busy,
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Password,
                            imeAction = ImeAction.Done,
                        ),
                        keyboardActions = KeyboardActions(onDone = { if (!state.busy) submit() }),
                        modifier = Modifier.fillMaxWidth().kitFormField(formFocus, "confirmPassword").testTag("change-password-confirm-input"),
                    )
                    KitButton(
                        label = strings.changePasswordSubmit,
                        busyLabel = strings.changingPasswordLabel,
                        loading = state.busy,
                        onClick = submit,
                        modifier = Modifier.fillMaxWidth().testTag("change-password-submit"),
                    )
                }
            }
        }
    }

    state.outcomeSuccessMessage?.let { message ->
        AgentOutcomeDialog(
            status = ReceiptStatus.SUCCESS,
            title = state.outcomeSuccessTitle ?: strings.passwordChangedTitle,
            message = message,
            support = SupportDetails(agentCode = agentCode),
            onClose = {
                currentPassword = ""
                newPassword = ""
                confirmPassword = ""
                onDismissOutcome()
                onSuccessDone()
            },
            modifier = Modifier.testTag("change-password-outcome-dialog"),
        )
    }

    state.outcomeError?.let { error ->
        AgentOutcomeDialog(
            status = ReceiptStatus.FAILED,
            title = dashStrings.errorTitle,
            message = error.message,
            support = SupportDetails(agentCode = agentCode, requestId = error.requestId),
            onClose = onDismissOutcome,
            modifier = Modifier.testTag("change-password-outcome-dialog"),
        )
    }
}

@Composable
fun ProfileChangeTpinScreen(
    state: SecurityChangeUiState,
    tpinSet: Boolean,
    agentCode: String? = null,
    onSendOtp: () -> Unit,
    onTickTimer: () -> Unit = {},
    onSubmitChange: (otp: String, newTpin: String, confirmTpin: String) -> Unit,
    onSubmitSetup: (newTpin: String, confirmTpin: String) -> Unit,
    onClearErrors: () -> Unit = {},
    onDismissOutcome: () -> Unit = {},
    onSuccessDone: () -> Unit = {},
    onBack: () -> Unit,
) {
    val colors = KitTheme.colors
    val dashStrings = rememberDashboardStrings()
    val strings = rememberSecurityChangeStrings()
    val spacing = KitTheme.spacing
    var otp by remember { mutableStateOf("") }
    var newTpin by remember { mutableStateOf("") }
    var confirmTpin by remember { mutableStateOf("") }

    LaunchedEffect(state.otpResendInSeconds) {
        if ((state.otpResendInSeconds ?: 0) > 0) {
            delay(1_000)
            onTickTimer()
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("change-tpin-screen"),
    ) {
        KitTopAppBar(
            title = if (tpinSet) strings.changeTpinTitle else strings.setupTpinTitle,
            onBack = onBack,
            backContentDescription = dashStrings.backLabel,
        )
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.lg),
        ) {
            item(key = "change-tpin-form") {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = if (tpinSet) strings.tpinChangeOtpHelp else strings.tpinSetupHelp,
                        style = KitTheme.type.caption,
                        color = colors.textSecondary,
                    )
                    if (tpinSet) {
                        val resendLeft = state.otpResendInSeconds
                        val otpButtonLabel = when {
                            state.otpChallengeId == null -> strings.sendOtpLabel
                            resendLeft != null && resendLeft > 0 ->
                                String.format(strings.resendInFormat, resendLeft)
                            else -> strings.resendOtpLabel
                        }
                        KitButton(
                            label = otpButtonLabel,
                            busyLabel = strings.sendingOtpLabel,
                            loading = state.otpSending,
                            enabled = !state.busy && !state.otpSending && (resendLeft == null || resendLeft <= 0),
                            variant = if (state.otpChallengeId == null) KitButtonVariant.Primary else KitButtonVariant.Outline,
                            onClick = onSendOtp,
                            modifier = Modifier.fillMaxWidth().testTag("change-tpin-send-otp"),
                        )
                        state.otpSendsLeft?.let { sendsLeft ->
                            Text(
                                text = String.format(strings.sendsLeftFormat, sendsLeft),
                                style = KitTheme.type.caption,
                                color = colors.textSecondary,
                            )
                        }
                        if (state.otpChallengeId != null) {
                            val formFocus = rememberKitFormFocusState("otp", "newTpin", "confirmTpin")
                            val errorMap = remember(state.otpError, state.newTpinError, state.confirmTpinError) {
                                mapOf(
                                    "otp" to state.otpError,
                                    "newTpin" to state.newTpinError,
                                    "confirmTpin" to state.confirmTpinError,
                                )
                            }
                            KitScrollToFirstErrorEffect(errors = errorMap, formState = formFocus)
                            KitDigitInput(
                                value = otp,
                                onValueChange = {
                                    otp = it
                                    onClearErrors()
                                },
                                label = strings.otpLabel,
                                length = 6,
                                masked = false,
                                error = state.otpError,
                                enabled = !state.busy,
                                modifier = Modifier.testTag("change-tpin-otp-input"),
                            )
                        }
                    }
                    if (!tpinSet || state.otpChallengeId != null) {
                        KitDigitInput(
                            value = newTpin,
                            onValueChange = {
                                newTpin = it
                                onClearErrors()
                            },
                            label = strings.newTpinLabel,
                            length = 6,
                            masked = true,
                            error = state.newTpinError,
                            enabled = !state.busy,
                            modifier = Modifier.testTag("change-tpin-new-input"),
                        )
                        KitDigitInput(
                            value = confirmTpin,
                            onValueChange = {
                                confirmTpin = it
                                onClearErrors()
                            },
                            label = strings.confirmTpinLabel,
                            length = 6,
                            masked = true,
                            error = state.confirmTpinError,
                            enabled = !state.busy,
                            modifier = Modifier.testTag("change-tpin-confirm-input"),
                        )
                        KitButton(
                            label = if (tpinSet) strings.changeTpinSubmit else strings.setupTpinSubmit,
                            busyLabel = if (tpinSet) strings.changingTpinLabel else strings.settingUpTpinLabel,
                            loading = state.busy,
                            onClick = {
                                if (tpinSet) onSubmitChange(otp, newTpin, confirmTpin)
                                else onSubmitSetup(newTpin, confirmTpin)
                            },
                            modifier = Modifier.fillMaxWidth().testTag("change-tpin-submit"),
                        )
                    }
                }
            }
        }
    }

    state.outcomeSuccessMessage?.let { message ->
        AgentOutcomeDialog(
            status = ReceiptStatus.SUCCESS,
            title = state.outcomeSuccessTitle ?: if (tpinSet) strings.tpinChangedTitle else strings.tpinSetupTitleSuccess,
            message = message,
            support = SupportDetails(agentCode = agentCode),
            onClose = {
                otp = ""
                newTpin = ""
                confirmTpin = ""
                onDismissOutcome()
                onSuccessDone()
            },
            modifier = Modifier.testTag("change-tpin-outcome-dialog"),
        )
    }

    state.outcomeError?.let { error ->
        AgentOutcomeDialog(
            status = ReceiptStatus.FAILED,
            title = dashStrings.errorTitle,
            message = error.message,
            support = SupportDetails(agentCode = agentCode, requestId = error.requestId),
            onClose = onDismissOutcome,
            modifier = Modifier.testTag("change-tpin-outcome-dialog"),
        )
    }
}

@Composable
fun ProfileDevicesScreen(
    agentCode: String?,
    state: DevicesUiState = DevicesUiState(),
    onBack: () -> Unit,
    onRefresh: () -> Unit = {},
    onSelectTab: (DevicesTab) -> Unit = {},
    onLoadSubscriptions: () -> Unit = {},
    onLoadMoreSubscriptions: () -> Unit = {},
    onLoadDispatches: () -> Unit = {},
    onLoadMoreDispatches: () -> Unit = {},
    onSelectBooking: (String) -> Unit = {},
    onDispatchMobileChange: (String) -> Unit = {},
    onLookupRecipient: () -> Unit = {},
    onDispatchShippingChange: (String) -> Unit = {},
    onDispatchQuantityChange: (String) -> Unit = {},
    onSubmitDispatch: () -> Unit = {},
    onCheckPendingDispatch: () -> Unit = {},
    onRetryPendingDispatch: () -> Unit = {},
    onOpenDispatchDetail: (String) -> Unit = {},
    onDismissDispatchReceipt: () -> Unit = {},
    onDismissDispatchOutcomeError: () -> Unit = {},
) {
    val colors = KitTheme.colors
    val strings = rememberDashboardStrings()
    val spacing = KitTheme.spacing
    val context = LocalContext.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val deviceName = "${Build.MANUFACTURER} ${Build.MODEL}".trim().ifBlank { "Android device" }

    val visibleTabs = remember(state.isDistributor) {
        if (state.isDistributor) {
            listOf(DevicesTab.ORDERS, DevicesTab.SUBSCRIPTION, DevicesTab.DISPATCH)
        } else {
            listOf(DevicesTab.ORDERS, DevicesTab.SUBSCRIPTION)
        }
    }

    LaunchedEffect(state.selectedTab, state.isDistributor) {
        when (state.selectedTab) {
            DevicesTab.SUBSCRIPTION -> {
                if (!state.subscriptionsLoaded && !state.subscriptionsLoading && state.subscriptionsError == null) {
                    onLoadSubscriptions()
                }
            }
            DevicesTab.DISPATCH -> {
                if (state.isDistributor && !state.dispatchesLoaded && !state.dispatchesLoading && state.dispatchesError == null) {
                    onLoadDispatches()
                }
            }
            DevicesTab.ORDERS -> Unit
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-devices-screen"),
    ) {
        KitTopAppBar(
            title = strings.devicesTitle,
            onBack = onBack,
            backContentDescription = strings.backLabel,
        )
        KitSegmentedTabs(
            tabs = visibleTabs,
            selected = state.selectedTab.takeIf { it in visibleTabs } ?: DevicesTab.ORDERS,
            onSelect = onSelectTab,
            tabLabel = { tab ->
                when (tab) {
                    DevicesTab.ORDERS -> strings.devices.ordersTab
                    DevicesTab.SUBSCRIPTION -> strings.devices.subscriptionTab
                    DevicesTab.DISPATCH -> strings.devices.dispatchTab
                }
            },
            tabTestTag = { tab ->
                when (tab) {
                    DevicesTab.ORDERS -> "devices-tab-orders"
                    DevicesTab.SUBSCRIPTION -> "devices-tab-subscription"
                    DevicesTab.DISPATCH -> "devices-tab-dispatch"
                }
            },
            modifier = Modifier
                .padding(horizontal = spacing.lg, vertical = spacing.sm)
                .testTag("devices-tabs"),
        )

        when (state.selectedTab.takeIf { it in visibleTabs } ?: DevicesTab.ORDERS) {
            DevicesTab.ORDERS -> {
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth().testTag("profile-devices-list"),
                    contentPadding = PaddingValues(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.lg),
                ) {
                    item(key = "current-device") {
                        KitCard(modifier = Modifier.fillMaxWidth().testTag("profile-devices-current-card")) {
                            Text(
                                text = strings.currentDeviceLabel,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                                modifier = Modifier.semantics { heading() },
                            )
                            KitDivider()
                            KitKeyValueList(
                                rows = buildList {
                                    add(KitKeyValueRow(strings.currentDeviceLabel, deviceName))
                                    agentCode?.let { add(KitKeyValueRow(strings.agentCodeLabel, it)) }
                                    add(KitKeyValueRow("Binding", "Active"))
                                },
                            )
                            KitDivider()
                            KitAlertBanner(
                                severity = KitAlertSeverity.Info,
                                message = strings.devicePolicyNote,
                            )
                        }
                    }

                    when {
                        state.loading && state.bookings == null && state.catalogue == null -> {
                            item(key = "devices-loading") {
                                Column(
                                    modifier = Modifier.fillMaxWidth().testTag("profile-devices-loading"),
                                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                                ) {
                                    repeat(2) { KitSkeletonCard() }
                                }
                            }
                        }
                        state.error != null && state.bookings == null && state.catalogue == null -> {
                            item(key = "devices-error") {
                                KitErrorState(
                                    title = strings.errorTitle,
                                    message = state.error.message,
                                    retryLabel = strings.retryLabel,
                                    onRetry = onRefresh,
                                    modifier = Modifier.testTag("profile-devices-error"),
                                )
                            }
                        }
                        else -> {
                            item(key = "bookings-heading") {
                                Text(
                                    text = strings.deviceBookingsSection,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                    modifier = Modifier.semantics { heading() },
                                )
                            }
                            val bookings = state.bookings?.items.orEmpty()
                            if (bookings.isEmpty()) {
                                item(key = "bookings-empty") {
                                    KitEmptyState(
                                        title = strings.deviceBookingsEmptyTitle,
                                        description = strings.deviceBookingsEmptyDesc,
                                        icon = Icons.Filled.Phone,
                                        modifier = Modifier.testTag("profile-devices-bookings-empty"),
                                    )
                                }
                            } else {
                                items(bookings, key = { "booking-${it.id}" }) { booking ->
                                    val statusTone = when (booking.status) {
                                        AppListDeviceBookingsResponseItemsItemStatus.DELIVERED,
                                        AppListDeviceBookingsResponseItemsItemStatus.BOOKED,
                                        AppListDeviceBookingsResponseItemsItemStatus.DISPATCHED,
                                        -> KitStatus.Success
                                        AppListDeviceBookingsResponseItemsItemStatus.PENDING -> KitStatus.Pending
                                        AppListDeviceBookingsResponseItemsItemStatus.FAILED,
                                        AppListDeviceBookingsResponseItemsItemStatus.CANCELLED,
                                        -> KitStatus.Failed
                                        AppListDeviceBookingsResponseItemsItemStatus.REFUNDED -> KitStatus.Neutral
                                    }
                                    val kindLabel = when (booking.model.kind) {
                                        AppListDeviceBookingsResponseItemsItemModelKind.RD -> strings.deviceKindRd
                                        AppListDeviceBookingsResponseItemsItemModelKind.MATM -> strings.deviceKindMatm
                                    }
                                    KitCard(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .testTag("profile-device-booking-${booking.id}"),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(
                                                    text = booking.model.name,
                                                    style = KitTheme.type.bodyMedium,
                                                    color = colors.textPrimary,
                                                )
                                                Text(
                                                    text = "$kindLabel · ${formatIstDateTimeSafe(booking.createdAt)}",
                                                    style = KitTheme.type.caption,
                                                    color = colors.textSecondary,
                                                )
                                            }
                                            KitStatusPill(
                                                status = statusTone,
                                                label = booking.status.name.lowercase().replaceFirstChar { it.uppercaseChar() },
                                            )
                                        }
                                        KitDivider()
                                        KitKeyValueList(
                                            rows = buildList {
                                                add(KitKeyValueRow(strings.deviceQuantityLabel, booking.quantity.toString()))
                                                add(KitKeyValueRow(strings.totalLabel, formatRupees(booking.total)))
                                                booking.courier?.takeIf { it.isNotBlank() }?.let {
                                                    add(KitKeyValueRow(strings.deviceCourierLabel, it))
                                                }
                                                booking.trackingNumber?.takeIf { it.isNotBlank() }?.let {
                                                    add(KitKeyValueRow(strings.deviceTrackingLabel, it))
                                                }
                                            },
                                        )
                                    }
                                }
                            }

                            val models = state.catalogue?.items.orEmpty()
                            if (models.isNotEmpty()) {
                                item(key = "catalogue-heading") {
                                    Text(
                                        text = strings.deviceCatalogueSection,
                                        style = KitTheme.type.sectionTitle,
                                        color = colors.textPrimary,
                                        modifier = Modifier.semantics { heading() },
                                    )
                                }
                                items(models, key = { "model-${it.id}" }) { model ->
                                    val kindLabel = when (model.kind) {
                                        AppListDeviceCatalogueResponseItemsItemKind.RD -> strings.deviceKindRd
                                        AppListDeviceCatalogueResponseItemsItemKind.MATM -> strings.deviceKindMatm
                                    }
                                    KitCard(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .testTag("profile-device-model-${model.id}"),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(
                                                    text = model.name,
                                                    style = KitTheme.type.bodyMedium,
                                                    color = colors.textPrimary,
                                                )
                                                Text(
                                                    text = "$kindLabel · ${formatRupees(model.total)}",
                                                    style = KitTheme.type.caption,
                                                    color = colors.textSecondary,
                                                )
                                            }
                                            KitStatusPill(
                                                status = if (model.available) KitStatus.Success else KitStatus.Neutral,
                                                label = if (model.available) strings.deviceStatusAvailable else strings.deviceStatusUnavailable,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            DevicesTab.SUBSCRIPTION -> {
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth().testTag("devices-subscription-list"),
                    contentPadding = PaddingValues(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                ) {
                    when {
                        state.subscriptionsLoading && !state.subscriptionsLoaded -> {
                            item(key = "subscriptions-loading") {
                                Column(
                                    modifier = Modifier.fillMaxWidth().testTag("devices-subscription-loading"),
                                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                                ) {
                                    repeat(2) { KitSkeletonCard() }
                                }
                            }
                        }
                        state.subscriptionsError != null && !state.subscriptionsLoaded -> {
                            item(key = "subscriptions-error") {
                                KitErrorState(
                                    title = strings.errorTitle,
                                    message = state.subscriptionsError.message,
                                    retryLabel = strings.retryLabel,
                                    onRetry = onLoadSubscriptions,
                                    modifier = Modifier.testTag("devices-subscription-error"),
                                )
                            }
                        }
                        state.subscriptions.isEmpty() -> {
                            item(key = "subscriptions-empty") {
                                KitEmptyState(
                                    title = strings.devices.subscriptionsEmptyTitle,
                                    description = strings.devices.subscriptionsEmptyDesc,
                                    icon = Icons.Filled.Phone,
                                    modifier = Modifier.testTag("devices-subscription-empty"),
                                )
                            }
                        }
                        else -> {
                            items(state.subscriptions, key = { "sub-${it.id}" }) { sub ->
                                val (statusTone, statusLabel) = when (sub.status) {
                                    AppListDeviceSubscriptionsResponseItemsItemStatus.ACTIVE ->
                                        KitStatus.Success to strings.devices.subscriptionStatusActive
                                    AppListDeviceSubscriptionsResponseItemsItemStatus.PENDING ->
                                        KitStatus.Pending to strings.devices.subscriptionStatusPending
                                    AppListDeviceSubscriptionsResponseItemsItemStatus.EXPIRED ->
                                        KitStatus.Failed to strings.devices.subscriptionStatusExpired
                                    AppListDeviceSubscriptionsResponseItemsItemStatus.CANCELLED ->
                                        KitStatus.Neutral to strings.devices.subscriptionStatusCancelled
                                }
                                KitCard(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("devices-subscription-row-${sub.id}"),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = sub.device,
                                                style = KitTheme.type.bodyMedium,
                                                color = colors.textPrimary,
                                            )
                                            Text(
                                                text = sub.plan,
                                                style = KitTheme.type.caption,
                                                color = colors.textSecondary,
                                            )
                                        }
                                        KitStatusPill(status = statusTone, label = statusLabel)
                                    }
                                    KitDivider()
                                    KitKeyValueList(
                                        rows = buildList {
                                            add(KitKeyValueRow(strings.devices.subscriptionPlanLabel, sub.plan))
                                            sub.serial?.takeIf { it.isNotBlank() }?.let {
                                                add(KitKeyValueRow(strings.devices.subscriptionSerialLabel, it))
                                            }
                                            add(KitKeyValueRow(strings.devices.subscriptionStartsLabel, sub.startsOn))
                                            sub.endsOn?.takeIf { it.isNotBlank() }?.let {
                                                add(KitKeyValueRow(strings.devices.subscriptionEndsLabel, it))
                                            }
                                            sub.renewsOn?.takeIf { it.isNotBlank() }?.let {
                                                add(KitKeyValueRow(strings.devices.subscriptionRenewsLabel, it))
                                            }
                                        },
                                    )
                                }
                            }
                            if (state.subscriptionsNextCursor != null) {
                                item(key = "subscriptions-load-more") {
                                    KitButton(
                                        label = strings.loadMore,
                                        onClick = onLoadMoreSubscriptions,
                                        enabled = !state.subscriptionsLoadingMore,
                                        variant = KitButtonVariant.Secondary,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .testTag("devices-subscription-load-more"),
                                    )
                                }
                            }
                        }
                    }
                }
            }

            DevicesTab.DISPATCH -> {
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth().testTag("devices-dispatch-list"),
                    contentPadding = PaddingValues(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.lg),
                ) {
                    item(key = "dispatch-form") {
                        KitCard(modifier = Modifier.fillMaxWidth().testTag("devices-dispatch-form")) {
                            Text(
                                text = strings.devices.dispatchFormTitle,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                                modifier = Modifier.semantics { heading() },
                            )
                            KitDivider()
                            val eligible = state.eligibleBookings
                            if (eligible.isEmpty()) {
                                KitEmptyState(
                                    title = strings.devices.dispatchNoOrdersTitle,
                                    description = strings.devices.dispatchNoOrdersDesc,
                                    icon = Icons.Filled.Phone,
                                    modifier = Modifier.testTag("devices-dispatch-no-orders"),
                                )
                            } else {
                                val selectedOrder = eligible.firstOrNull { it.id == state.selectedBookingId }
                                KitSelect(
                                    label = strings.devices.dispatchOrderLabel,
                                    options = eligible,
                                    selected = selectedOrder,
                                    onSelect = { onSelectBooking(it.id) },
                                    optionLabel = { b ->
                                        val rem = b.remainingQuantity ?: 0L
                                        "${b.model.name} (${b.id}) · ${strings.devices.dispatchRemainingFormat.format(rem)}"
                                    },
                                    placeholder = strings.devices.dispatchOrderSelectHint,
                                    error = state.dispatchFieldErrors.order,
                                    modifier = Modifier.testTag("devices-dispatch-order"),
                                )
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(spacing.sm),
                                    verticalAlignment = Alignment.Top,
                                ) {
                                    KitTextField(
                                        value = state.dispatchMobile,
                                        onValueChange = onDispatchMobileChange,
                                        label = strings.devices.dispatchMobileLabel,
                                        placeholder = strings.devices.dispatchMobilePlaceholder,
                                        error = state.dispatchFieldErrors.mobile,
                                        keyboardOptions = KeyboardOptions(
                                            keyboardType = KeyboardType.Phone,
                                            imeAction = ImeAction.Search,
                                        ),
                                        keyboardActions = KeyboardActions(onSearch = { onLookupRecipient() }),
                                        modifier = Modifier.weight(1f).testTag("devices-dispatch-mobile"),
                                    )
                                    KitButton(
                                        label = if (state.dispatchLookingUp) strings.devices.dispatchLookingUpLabel else strings.devices.dispatchLookupLabel,
                                        onClick = onLookupRecipient,
                                        enabled = !state.dispatchLookingUp && !state.dispatchSubmitting,
                                        variant = KitButtonVariant.Secondary,
                                        size = KitButtonSize.Md,
                                        modifier = Modifier
                                            .padding(top = spacing.lg)
                                            .testTag("devices-dispatch-lookup"),
                                    )
                                }
                                state.dispatchRecipient?.let { recipient ->
                                    KitAlertBanner(
                                        severity = KitAlertSeverity.Success,
                                        message = "${strings.devices.dispatchRecipientLabel}: ${recipient.name}",
                                        modifier = Modifier.testTag("devices-dispatch-recipient"),
                                    )
                                }
                                KitTextField(
                                    value = state.dispatchShipping,
                                    onValueChange = onDispatchShippingChange,
                                    label = strings.devices.dispatchShippingLabel,
                                    placeholder = strings.devices.dispatchShippingPlaceholder,
                                    error = state.dispatchFieldErrors.shipping,
                                    maxLength = 500,
                                    singleLine = false,
                                    minLines = 2,
                                    modifier = Modifier.fillMaxWidth().testTag("devices-dispatch-shipping"),
                                )
                                KitTextField(
                                    value = state.dispatchQuantity,
                                    onValueChange = onDispatchQuantityChange,
                                    label = strings.devices.dispatchQuantityLabel,
                                    error = state.dispatchFieldErrors.quantity,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    modifier = Modifier.fillMaxWidth().testTag("devices-dispatch-quantity"),
                                )
                                KitButton(
                                    label = if (state.dispatchSubmitting) strings.devices.dispatchSubmittingLabel else strings.devices.dispatchSubmitLabel,
                                    onClick = onSubmitDispatch,
                                    enabled = !state.dispatchSubmitting,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("devices-dispatch-submit"),
                                )
                            }
                        }
                    }

                    state.pendingDispatch?.let { pending ->
                        item(key = "dispatch-pending") {
                            KitCard(modifier = Modifier.fillMaxWidth().testTag("devices-dispatch-pending")) {
                                KitAlertBanner(
                                    severity = KitAlertSeverity.Warning,
                                    message = pending.message.ifBlank { strings.devices.dispatchPendingTitle },
                                )
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(spacing.sm),
                                ) {
                                    KitButton(
                                        label = if (pending.checking) strings.devices.dispatchCheckingStatusLabel else strings.devices.dispatchCheckStatusLabel,
                                        onClick = onCheckPendingDispatch,
                                        enabled = !pending.checking && !state.dispatchSubmitting,
                                        variant = KitButtonVariant.Secondary,
                                        modifier = Modifier
                                            .weight(1f)
                                            .testTag("devices-dispatch-check-status"),
                                    )
                                    KitButton(
                                        label = strings.devices.dispatchRetryLabel,
                                        onClick = onRetryPendingDispatch,
                                        enabled = !pending.checking && !state.dispatchSubmitting,
                                        modifier = Modifier
                                            .weight(1f)
                                            .testTag("devices-dispatch-retry"),
                                    )
                                }
                            }
                        }
                    }

                    item(key = "dispatch-history-heading") {
                        Text(
                            text = strings.devices.dispatchHistoryTitle,
                            style = KitTheme.type.sectionTitle,
                            color = colors.textPrimary,
                            modifier = Modifier
                                .semantics { heading() }
                                .testTag("devices-dispatch-history"),
                        )
                    }

                    when {
                        state.dispatchesLoading && !state.dispatchesLoaded -> {
                            item(key = "dispatches-loading") {
                                Column(
                                    modifier = Modifier.fillMaxWidth().testTag("devices-dispatch-history-loading"),
                                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                                ) {
                                    repeat(2) { KitSkeletonCard() }
                                }
                            }
                        }
                        state.dispatchesError != null && !state.dispatchesLoaded -> {
                            item(key = "dispatches-error") {
                                KitErrorState(
                                    title = strings.errorTitle,
                                    message = state.dispatchesError.message,
                                    retryLabel = strings.retryLabel,
                                    onRetry = onLoadDispatches,
                                    modifier = Modifier.testTag("devices-dispatch-history-error"),
                                )
                            }
                        }
                        state.dispatches.isEmpty() -> {
                            item(key = "dispatches-empty") {
                                KitEmptyState(
                                    title = strings.devices.dispatchHistoryEmptyTitle,
                                    description = strings.devices.dispatchHistoryEmptyDesc,
                                    icon = Icons.Filled.Phone,
                                    modifier = Modifier.testTag("devices-dispatch-history-empty"),
                                )
                            }
                        }
                        else -> {
                            items(state.dispatches, key = { "dispatch-${it.id}" }) { item ->
                                KitCard(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("devices-dispatch-row-${item.id}")
                                        .clickable { onOpenDispatchDetail(item.id) },
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = item.device,
                                                style = KitTheme.type.bodyMedium,
                                                color = colors.textPrimary,
                                            )
                                            Text(
                                                text = "${item.recipientName} · ${formatIstDateTimeSafe(item.createdAt)}",
                                                style = KitTheme.type.caption,
                                                color = colors.textSecondary,
                                            )
                                        }
                                        KitStatusPill(
                                            status = if (item.status.equals("pending", ignoreCase = true)) {
                                                KitStatus.Pending
                                            } else {
                                                KitStatus.Success
                                            },
                                            label = if (item.status.equals("pending", ignoreCase = true)) {
                                                strings.statusPendingLabel
                                            } else {
                                                strings.devices.dispatchStatusRecorded
                                            },
                                        )
                                    }
                                    KitDivider()
                                    KitKeyValueList(
                                        rows = listOf(
                                            KitKeyValueRow(strings.deviceQuantityLabel, item.quantity.toString()),
                                            KitKeyValueRow(strings.devices.dispatchBookingIdLabel, item.bookingId),
                                        ),
                                    )
                                }
                            }
                            if (state.dispatchesNextCursor != null) {
                                item(key = "dispatches-load-more") {
                                    KitButton(
                                        label = strings.loadMore,
                                        onClick = onLoadMoreDispatches,
                                        enabled = !state.dispatchesLoadingMore,
                                        variant = KitButtonVariant.Secondary,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .testTag("devices-dispatch-load-more"),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    state.activeDispatchReceipt?.let { receipt ->
        KitModalDialog(
            title = strings.receiptTitle,
            onDismissRequest = onDismissDispatchReceipt,
            confirmLabel = strings.closeLabel,
            onConfirm = onDismissDispatchReceipt,
        ) {
            CommonReceiptScreen(
                receipt = receipt,
                onShare = {
                    scope.launch {
                        val uri = createReceiptImageUri(context, receipt)
                        shareReceipt(context, uri)
                    }
                },
                onDone = onDismissDispatchReceipt,
                modifier = Modifier.testTag("devices-dispatch-receipt"),
            )
        }
    }

    state.dispatchOutcomeError?.let { err ->
        AgentOutcomeDialog(
            status = ReceiptStatus.FAILED,
            title = strings.errorTitle,
            message = err.message,
            support = SupportDetails(
                agentCode = agentCode,
                requestId = err.requestId,
            ),
            onClose = onDismissDispatchOutcomeError,
        )
    }
}

@Composable
fun ProfileTermsScreen(
    state: ProfileUiState,
    onBack: () -> Unit,
    onReadTerms: (AppGetProfileTermsResponseDocumentsItemDocument) -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberDashboardStrings()
    val securityStrings = rememberSecurityChangeStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-terms-screen"),
    ) {
        KitTopAppBar(
            title = strings.termsTitle,
            onBack = onBack,
            backContentDescription = strings.backLabel,
        )
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.lg),
        ) {
            when {
                state.terms.isNotEmpty() -> item(key = "terms-card") {
                    KitCard(modifier = Modifier.fillMaxWidth().testTag("profile-terms-card")) {
                        Text(
                            text = strings.termsSection,
                            style = KitTheme.type.sectionTitle,
                            color = colors.textPrimary,
                            modifier = Modifier.semantics { heading() },
                        )
                        Text(
                            text = strings.termsReadHint,
                            style = KitTheme.type.caption,
                            color = colors.textSecondary,
                        )
                        KitDivider()
                        state.terms.forEach { doc ->
                            TermsRow(doc = doc, onRead = { onReadTerms(doc.document) })
                        }
                    }
                }
                state.loading -> item(key = "terms-loading") { KitSkeletonCard() }
                else -> item(key = "terms-unavailable") {
                    Text(
                        text = strings.termsUnavailable,
                        style = KitTheme.type.body,
                        color = colors.textSecondary,
                        modifier = Modifier.testTag("profile-terms-unavailable"),
                    )
                }
            }
        }
    }
}

/** Full text of one terms document with the Accept button at the bottom while the current version is pending. */
@Composable
fun ProfileTermsReadScreen(
    document: AppGetProfileTermsResponseDocumentsItemDocument,
    state: ProfileUiState,
    onBack: () -> Unit,
    onAcceptTerms: (AppGetProfileTermsResponseDocumentsItemDocument, String) -> Unit,
) {
    val strings = rememberDashboardStrings()
    val item = state.terms.firstOrNull { it.document == document }
    val legal = when (document) {
        AppGetProfileTermsResponseDocumentsItemDocument.TERMS -> LegalDocument.TERMS
        AppGetProfileTermsResponseDocumentsItemDocument.REFERRAL_TERMS -> LegalDocument.REFERRAL_TERMS
    }
    val pending = item != null && item.acceptedVersion != item.currentVersion
    LegalDocumentScreen(
        document = legal,
        onBack = onBack,
        version = item?.currentVersion,
        footer = if (pending && item != null) {
            {
                KitButton(
                    label = strings.acceptTerms,
                    onClick = { onAcceptTerms(item.document, item.currentVersion) },
                    loading = state.acceptingDocument == item.document.name,
                    modifier = Modifier.fillMaxWidth().testTag("accept-terms-${item.document.name.lowercase()}"),
                )
            }
        } else {
            null
        },
    )
}

@Composable
fun ProfileIibfScreen(
    state: ProfileUiState,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberDashboardStrings()
    val securityStrings = rememberSecurityChangeStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-iibf-screen"),
    ) {
        KitTopAppBar(
            title = strings.iibfTitle,
            onBack = onBack,
            backContentDescription = strings.backLabel,
        )
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.lg),
        ) {
            item(key = "iibf-card") {
                KitCard(modifier = Modifier.fillMaxWidth().testTag("profile-iibf-card")) {
                    Text(
                        text = strings.iibfSection,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                    KitDivider()
                    val iibf = state.iibf
                    when {
                        state.iibfLoading && iibf == null -> KitSkeletonCard()
                        iibf == null -> {
                            Text(
                                text = "IIBF certificate status is unavailable right now.",
                                style = KitTheme.type.small,
                                color = colors.textSecondary,
                            )
                            KitButton(
                                label = strings.retryLabel,
                                onClick = onRefresh,
                                variant = KitButtonVariant.Outline,
                                size = KitButtonSize.Sm,
                                modifier = Modifier.testTag("profile-iibf-retry"),
                            )
                        }
                        else -> {
                            val statusLabel = when (iibf.status) {
                                AppGetIibfCertificateResponseStatus.NOT_UPLOADED -> "Not uploaded"
                                AppGetIibfCertificateResponseStatus.PENDING_REVIEW -> "Pending review"
                                AppGetIibfCertificateResponseStatus.APPROVED -> "Approved"
                                AppGetIibfCertificateResponseStatus.REJECTED -> "Rejected"
                            }
                            KitKeyValueList(
                                rows = buildList {
                                    add(KitKeyValueRow(strings.iibfStatusLabel, statusLabel))
                                    iibf.uploadedAt?.let {
                                        add(KitKeyValueRow(strings.iibfUploadedLabel, formatIstDateTimeSafe(it)))
                                    }
                                    iibf.reviewReason?.takeIf { it.isNotBlank() }?.let {
                                        add(KitKeyValueRow(strings.iibfReviewReasonLabel, it))
                                    }
                                },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ProfileSupportScreen(
    agentCode: String?,
    onBack: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberDashboardStrings()
    val securityStrings = rememberSecurityChangeStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val spacing = KitTheme.spacing
    val context = LocalContext.current

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-support-screen"),
    ) {
        KitTopAppBar(
            title = strings.supportTitle,
            onBack = onBack,
            backContentDescription = strings.backLabel,
        )
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.lg),
        ) {
            item(key = "support-card") {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(spacing.xs),
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Info,
                            contentDescription = null,
                            tint = colors.primary,
                            modifier = Modifier.size(18.dp),
                        )
                        Text(
                            text = strings.supportTitle,
                            style = KitTheme.type.sectionTitle,
                            color = colors.textPrimary,
                            modifier = Modifier.semantics { heading() },
                        )
                    }
                    KitDivider()
                    KitKeyValueList(
                        rows = buildList {
                            agentCode?.let { add(KitKeyValueRow(strings.agentCodeLabel, it)) }
                            add(KitKeyValueRow(strings.supportHoursLabel, strings.supportHoursValue))
                        },
                    )
                    Text(
                        text = strings.supportTip,
                        style = KitTheme.type.caption,
                        color = colors.textSecondary,
                    )
                    Text(
                        text = strings.supportClosureNote,
                        style = KitTheme.type.caption,
                        color = colors.textSecondary,
                        modifier = Modifier.testTag("support-closure-note"),
                    )
                    if (!agentCode.isNullOrBlank()) {
                        KitButton(
                            label = strings.copyAgentCode,
                            onClick = { copySupportText(context, agentCode) },
                            variant = KitButtonVariant.Outline,
                            size = KitButtonSize.Sm,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun ProfileReferralsScreen(
    state: ProfileUiState,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberDashboardStrings()
    val securityStrings = rememberSecurityChangeStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-referrals-screen"),
    ) {
        KitTopAppBar(
            title = strings.referralsTitle,
            onBack = onBack,
            backContentDescription = strings.backLabel,
        )
        when {
            state.referralsLoading && state.referrals == null -> {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                ) {
                    repeat(2) { KitSkeletonCard() }
                }
            }
            state.error != null && state.referrals == null -> {
                KitErrorState(
                    title = strings.errorTitle,
                    message = state.error.message,
                    retryLabel = strings.retryLabel,
                    onRetry = onRefresh,
                    modifier = Modifier.padding(spacing.lg),
                )
            }
            state.referrals != null -> {
                val ref = state.referrals
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                    contentPadding = PaddingValues(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                ) {
                    item(key = "referral-summary") {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            KitKeyValueList(
                                rows = listOf(
                                    KitKeyValueRow(strings.referralCodeLabel, ref.code),
                                    KitKeyValueRow(strings.referralTotalLabel, ref.total.toString()),
                                ),
                            )
                        }
                    }
                    if (ref.items.isEmpty()) {
                        item(key = "referrals-empty") {
                            KitEmptyState(
                                title = strings.referralsEmptyTitle,
                                description = strings.referralsEmptyDescription,
                                icon = Icons.Filled.Person,
                            )
                        }
                    } else {
                        items(ref.items, key = { "${it.name}-${it.mobileLast4}-${it.joinedAt}" }) { item ->
                            KitCard(modifier = Modifier.fillMaxWidth()) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = item.name,
                                            style = KitTheme.type.bodyMedium,
                                            color = colors.textPrimary,
                                        )
                                        Text(
                                            text = "XXXXXX${item.mobileLast4} · ${formatIstDateTimeSafe(item.joinedAt)}",
                                            style = KitTheme.type.caption,
                                            color = colors.textSecondary,
                                        )
                                    }
                                    KitStatusPill(
                                        status = if (item.status.equals("active", ignoreCase = true)) KitStatus.Success else KitStatus.Neutral,
                                        label = item.status.replaceFirstChar { it.uppercaseChar() },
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

@Composable
fun ProfileCommissionScreen(
    state: CommissionUiState,
    onBack: () -> Unit,
    onSelectTab: (CommissionTab) -> Unit,
    onSelectPreset: (DatePreset) -> Unit,
    onRefresh: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberDashboardStrings()
    val securityStrings = rememberSecurityChangeStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-commission-screen"),
    ) {
        KitTopAppBar(
            title = strings.commissionTitle,
            onBack = onBack,
            backContentDescription = strings.backLabel,
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = spacing.lg, vertical = spacing.sm),
            horizontalArrangement = Arrangement.spacedBy(spacing.sm),
        ) {
            FilterChip(
                selected = state.selectedTab == CommissionTab.PLAN,
                onClick = { onSelectTab(CommissionTab.PLAN) },
                label = { Text(strings.commissionPlanTab) },
                colors = FilterChipDefaults.filterChipColors(
                    selectedContainerColor = colors.primarySubtle,
                    selectedLabelColor = colors.primary,
                ),
                modifier = Modifier.testTag("commission-tab-plan"),
            )
            FilterChip(
                selected = state.selectedTab == CommissionTab.EARNINGS,
                onClick = { onSelectTab(CommissionTab.EARNINGS) },
                label = { Text(strings.commissionEarningsTab) },
                colors = FilterChipDefaults.filterChipColors(
                    selectedContainerColor = colors.primarySubtle,
                    selectedLabelColor = colors.primary,
                ),
                modifier = Modifier.testTag("commission-tab-earnings"),
            )
        }
        when {
            state.loading && state.plan == null && state.earnings == null -> {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(spacing.lg)
                        .testTag("commission-loading"),
                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                ) {
                    repeat(2) { KitSkeletonCard() }
                }
            }
            state.error != null && state.plan == null && state.earnings == null -> {
                KitErrorState(
                    title = strings.errorTitle,
                    message = state.error.message,
                    retryLabel = strings.retryLabel,
                    onRetry = onRefresh,
                    modifier = Modifier.padding(spacing.lg).testTag("commission-error"),
                )
            }
            state.selectedTab == CommissionTab.PLAN -> {
                val items = state.plan?.items.orEmpty()
                if (items.isEmpty()) {
                    KitEmptyState(
                        title = strings.commissionSlabsEmptyTitle,
                        description = strings.commissionSlabsEmptyDesc,
                        icon = Icons.Filled.Info,
                        modifier = Modifier.padding(spacing.lg).testTag("commission-empty"),
                    )
                } else {
                    LazyColumn(
                        modifier = Modifier.weight(1f).fillMaxWidth().testTag("commission-plan-list"),
                        contentPadding = PaddingValues(spacing.lg),
                        verticalArrangement = Arrangement.spacedBy(spacing.lg),
                    ) {
                        items(items, key = { "plan-${it.service.name}" }) { servicePlan ->
                            val serviceCode = servicePlan.service.name.lowercase()
                            KitCard(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("commission-plan-item-$serviceCode"),
                            ) {
                                Text(
                                    text = DashboardServiceLabels.label(serviceCode, lang),
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                    modifier = Modifier.semantics { heading() },
                                )
                                if (servicePlan.slabs.isEmpty()) {
                                    KitDivider()
                                    Text(
                                        text = strings.commissionSlabsEmptyTitle,
                                        style = KitTheme.type.caption,
                                        color = colors.textSecondary,
                                    )
                                } else {
                                    servicePlan.slabs.forEach { slab ->
                                        KitDivider()
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(
                                                    text = formatCommissionSlabRange(slab.minAmount, slab.maxAmount, lang),
                                                    style = KitTheme.type.bodyMedium,
                                                    color = colors.textPrimary,
                                                )
                                                Text(
                                                    text = "${strings.commissionSlabRateLabel}: ${formatCommissionRate(slab.rate)}",
                                                    style = KitTheme.type.caption,
                                                    color = colors.textSecondary,
                                                )
                                            }
                                            KitStatusPill(
                                                status = if (slab.kind == AppGetCommissionPlanResponseItemsItemSlabsItemKind.COMMISSION) {
                                                    KitStatus.Success
                                                } else {
                                                    KitStatus.Neutral
                                                },
                                                label = if (slab.kind == AppGetCommissionPlanResponseItemsItemSlabsItemKind.COMMISSION) {
                                                    strings.commissionKindCommission
                                                } else {
                                                    strings.commissionKindCharge
                                                },
                                            )
                                        }
                                        slab.gstNote?.takeIf { it.isNotBlank() }?.let { note ->
                                            Text(
                                                text = note,
                                                style = KitTheme.type.caption,
                                                color = colors.textSecondary,
                                            )
                                        }
                                        slab.tdsNote?.takeIf { it.isNotBlank() }?.let { note ->
                                            Text(
                                                text = note,
                                                style = KitTheme.type.caption,
                                                color = colors.textSecondary,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            else -> {
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth().testTag("commission-earnings-list"),
                    contentPadding = PaddingValues(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.lg),
                ) {
                    item(key = "earnings-presets") {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(spacing.sm),
                        ) {
                            listOf(
                                DatePreset.THIS_MONTH to "commission-preset-this-month",
                                DatePreset.LAST_7_DAYS to "commission-preset-last-7-days",
                                DatePreset.TODAY to "commission-preset-today",
                            ).forEach { (preset, tag) ->
                                FilterChip(
                                    selected = state.preset == preset,
                                    onClick = { onSelectPreset(preset) },
                                    label = { Text(preset.label) },
                                    colors = FilterChipDefaults.filterChipColors(
                                        selectedContainerColor = colors.primarySubtle,
                                        selectedLabelColor = colors.primary,
                                    ),
                                    modifier = Modifier.testTag(tag),
                                )
                            }
                        }
                    }
                    state.earnings?.let { earnings ->
                        item(key = "earnings-summary") {
                            KitCard(modifier = Modifier.fillMaxWidth().testTag("commission-earnings-summary")) {
                                Text(
                                    text = strings.commissionTotalEarnedLabel,
                                    style = KitTheme.type.caption,
                                    color = colors.textSecondary,
                                )
                                Text(
                                    text = formatRupees(earnings.earned),
                                    style = KitTheme.type.numeric,
                                    color = colors.textPrimary,
                                )
                                Text(
                                    text = "${earnings.from} – ${earnings.to}",
                                    style = KitTheme.type.caption,
                                    color = colors.textSecondary,
                                )
                            }
                        }
                        if (earnings.items.isEmpty()) {
                            item(key = "earnings-empty") {
                                KitEmptyState(
                                    title = strings.commissionEarningsEmptyTitle,
                                    description = strings.commissionEarningsEmptyDesc,
                                    icon = Icons.Filled.Info,
                                    modifier = Modifier.testTag("commission-empty"),
                                )
                            }
                        } else {
                            items(earnings.items, key = { "earned-${it.service.name}" }) { item ->
                                val serviceCode = item.service.name.lowercase()
                                KitCard(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("commission-earnings-item-$serviceCode"),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = DashboardServiceLabels.label(serviceCode, lang),
                                                style = KitTheme.type.bodyMedium,
                                                color = colors.textPrimary,
                                            )
                                            Text(
                                                text = "${strings.commissionTransactionsLabel}: ${item.transactionCount}",
                                                style = KitTheme.type.caption,
                                                color = colors.textSecondary,
                                            )
                                        }
                                        Text(
                                            text = formatRupees(item.earned),
                                            style = KitTheme.type.bodyMedium,
                                            color = colors.textPrimary,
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
