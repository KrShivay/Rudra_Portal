package com.application.rdagent.cms

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Scaffold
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
import androidx.compose.ui.text.input.KeyboardType
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetCmsDepositionResponseStatus
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItemFieldsItemFormat
import com.application.rdagent.common.api.generated.AppListCmsPaymentsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListCmsPaymentsResponseItemsItemStatus
import com.application.rdagent.common.ui.AgentAmountField
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.ReceiptScreen
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.ReportList
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.WalletBalanceRow
import com.application.rdagent.common.ui.createReceiptImageUri
import com.application.rdagent.common.ui.formatIstDate
import com.application.rdagent.common.ui.formatRupees
import com.application.rdagent.common.ui.rememberAgentStrings
import com.application.rdagent.common.ui.rememberAmountInWords
import com.application.rdagent.common.ui.shareReceipt
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDigitInput
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitIconButton
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitSearchSelect
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitStickyBottomBar
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.KitFormFocusState
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.delay

@Composable
fun CmsHomeScreen(
    state: CmsUiState,
    wallet: WalletBalance?,
    agentCode: String?,
    onBack: () -> Unit,
    onRetryBillers: () -> Unit,
    onSelectBiller: (AppListCmsBillersResponseItemsItem?) -> Unit,
    onFieldChange: (String, String) -> Unit,
    onFetchReference: () -> Unit,
    onOpenReports: () -> Unit,
    onResumePending: () -> Unit,
    onDismissPendingBanner: () -> Unit,
    onDismissOutcome: () -> Unit,
    onSelectTab: (CmsTab) -> Unit = {},
    onPickupCodeChange: (String) -> Unit = {},
    onPickupAmountChange: (String) -> Unit = {},
    onPickupProceed: () -> Unit = {},
    onPickupBack: () -> Unit = {},
    onPickupRetryTpin: () -> Unit = {},
    onPickupCheckPending: () -> Unit = {},
    onPickupOtpChange: (String) -> Unit = {},
    onPickupVerifyOtp: () -> Unit = {},
    onPickupResendOtp: () -> Unit = {},
    onPickupRestart: () -> Unit = {},
    onRefreshToday: () -> Unit = {},
    onLoadMoreToday: () -> Unit = {},
    onOpenTodayPayment: (String) -> Unit = {},
) {
    val colors = KitTheme.colors
    val strings = rememberCmsStrings()
    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.title,
                onBack = onBack,
                actions = {
                    KitIconButton(
                        icon = Icons.AutoMirrored.Filled.List,
                        contentDescription = strings.reportsContentDescription,
                        onClick = onOpenReports,
                        modifier = Modifier.testTag("cms-reports-button"),
                    )
                },
            )
        },
        bottomBar = {
            if (state.activeTab == CmsTab.COLLECTION) {
                KitStickyBottomBar {
                    KitButton(
                        label = strings.fetchReference,
                        onClick = onFetchReference,
                        loading = state.fetchingReference,
                        busyLabel = strings.fetching,
                        enabled = !state.billersLoading && !state.fetchingReference,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("cms-fetch-button"),
                    )
                }
            }
        },
    ) { padding ->
        val fieldIds = listOf("biller") + state.selectedBiller?.fields?.map { it.id }.orEmpty()
        val formFocus = remember(fieldIds) { KitFormFocusState(fieldIds) }
        val errorMap = remember(state.billerError, state.fieldErrors) {
            buildMap<String, String?> {
                put("biller", state.billerError)
                putAll(state.fieldErrors)
            }
        }
        KitScrollToFirstErrorEffect(errors = errorMap, formState = formFocus)
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("cms-home-list"),
            contentPadding = PaddingValues(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            if (wallet != null) {
                item(key = "wallet") {
                    MaskedBalance(
                        amountPaise = wallet.availablePaise,
                        onRefresh = {},
                        label = strings.availableBalanceLabel,
                        textStyle = KitTheme.type.small,
                    )
                }
            }

            item(key = "cms-tabs") {
                KitSegmentedTabs(
                    tabs = CmsTab.entries,
                    selected = state.activeTab,
                    onSelect = onSelectTab,
                    tabLabel = { tab ->
                        when (tab) {
                            CmsTab.COLLECTION -> strings.collectionTabLabel
                            CmsTab.CASH_PICKUP -> strings.cashPickupTitle
                            CmsTab.TODAY -> strings.todayTab
                        }
                    },
                    tabTestTag = { tab -> "cms-tab-${tab.name.lowercase()}" },
                    modifier = Modifier.testTag("cms-tabs"),
                )
            }

            if (state.activeTab == CmsTab.TODAY) {
                item(key = "today-refresh") {
                    KitButton(
                        label = strings.refresh,
                        onClick = onRefreshToday,
                        loading = state.todayLoading,
                        variant = KitButtonVariant.Outline,
                        size = KitButtonSize.Sm,
                        modifier = Modifier.testTag("cms-today-refresh"),
                    )
                }
                state.todayError?.let { error ->
                    item(key = "today-error") {
                        KitErrorState(
                            title = strings.todayErrorTitle,
                            message = error,
                            retryLabel = strings.retry,
                            onRetry = onRefreshToday,
                            modifier = Modifier.testTag("cms-today-error"),
                        )
                    }
                }
                if (state.todayLoading && state.todayItems.isEmpty()) {
                    item(key = "today-loading") { KitSkeletonCard(modifier = Modifier.testTag("cms-today-loading")) }
                } else if (state.todayItems.isEmpty() && state.todayError == null) {
                    item(key = "today-empty") {
                        KitEmptyState(
                            title = strings.todayEmptyTitle,
                            description = strings.todayEmptyDescription,
                            actionLabel = strings.refresh,
                            onAction = onRefreshToday,
                            modifier = Modifier.testTag("cms-today-empty"),
                        )
                    }
                }
                items(count = state.todayItems.size, key = { "today-${state.todayItems[it].id}" }) { index ->
                    TodayPaymentCard(state.todayItems[index], strings, onOpenTodayPayment)
                }
                if (state.todayNextCursor != null) {
                    item(key = "today-more") {
                        KitButton(
                            label = strings.loadMoreButton,
                            onClick = onLoadMoreToday,
                            enabled = !state.todayLoading,
                            variant = KitButtonVariant.Outline,
                            modifier = Modifier.fillMaxWidth().testTag("cms-today-next"),
                        )
                    }
                }
            } else if (state.activeTab == CmsTab.CASH_PICKUP) {
                item(key = "cash-pickup") {
                    CashPickupSection(
                        state = state,
                        strings = strings,
                        onCodeChange = onPickupCodeChange,
                        onAmountChange = onPickupAmountChange,
                        onProceed = onPickupProceed,
                        onBack = onPickupBack,
                        onRetryTpin = onPickupRetryTpin,
                        onCheckPending = onPickupCheckPending,
                        onOtpChange = onPickupOtpChange,
                        onVerifyOtp = onPickupVerifyOtp,
                        onResendOtp = onPickupResendOtp,
                        onRestart = onPickupRestart,
                    )
                }
            } else {
                if (state.availablePendingRecord != null) {
                    item(key = "pending-banner") {
                        KitAlertBanner(
                            severity = KitAlertSeverity.Warning,
                            title = strings.unfinishedTitle,
                            message = strings.unfinishedMessage,
                            actionLabel = strings.resume,
                            onAction = onResumePending,
                            modifier = Modifier.testTag("cms-pending-banner"),
                        )
                    }
                }
                item(key = "biller-section") {
                    when {
                        state.billersLoading && state.billers.isEmpty() -> KitSkeletonCard()
                        state.billersError != null && state.billers.isEmpty() -> KitErrorState(
                            title = strings.billersUnavailable,
                            message = state.billersError,
                            retryLabel = strings.retry,
                            onRetry = onRetryBillers,
                            modifier = Modifier.testTag("cms-billers-error"),
                        )
                        else -> {
                            KitSearchSelect(
                                label = strings.billerLabel,
                                options = state.billers,
                                selected = state.selectedBiller,
                                onSelect = onSelectBiller,
                                optionLabel = { it.name },
                                placeholder = strings.selectBillerPlaceholder,
                                error = state.billerError,
                                enabled = !state.fetchingReference,
                                modifier = Modifier.kitFormField(formFocus, "biller", focusable = false).testTag("cms-biller-select"),
                            )
                        }
                    }
                }

                val selectedBiller = state.selectedBiller
                if (selectedBiller != null) {
                    items(
                        count = selectedBiller.fields.size,
                        key = { idx -> "field-${selectedBiller.fields[idx].id}" },
                    ) { idx ->
                        val field = selectedBiller.fields[idx]
                        val keyboardType = when (field.format) {
                            AppListCmsBillersResponseItemsItemFieldsItemFormat.DIGITS,
                            AppListCmsBillersResponseItemsItemFieldsItemFormat.MOBILE,
                            -> KeyboardType.Number
                            AppListCmsBillersResponseItemsItemFieldsItemFormat.ALPHANUMERIC -> KeyboardType.Text
                        }
                        KitTextField(
                            value = state.fieldValues[field.id].orEmpty(),
                            onValueChange = { onFieldChange(field.id, it) },
                            label = if (field.required) "${field.label} *" else field.label,
                            error = state.fieldErrors[field.id],
                            enabled = !state.fetchingReference,
                            keyboardOptions = KeyboardOptions(
                                keyboardType = keyboardType,
                                autoCorrectEnabled = false,
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .kitFormField(formFocus, field.id)
                                .testTag("cms-field-${field.id}"),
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

@Composable
private fun TodayPaymentCard(
    payment: AppListCmsPaymentsResponseItemsItem,
    strings: CmsMessageSet,
    onOpen: (String) -> Unit,
) {
    val colors = KitTheme.colors
    KitCard(modifier = Modifier.fillMaxWidth().testTag("cms-today-row-${payment.id}")) {
        Text(formatRupees(payment.total), style = KitTheme.type.sectionTitle, color = colors.textPrimary)
        val name = if (payment.kind == "cash_pickup") strings.cashPickupTitle else payment.billerName
        Text("$name · ${payment.reference}", style = KitTheme.type.small, color = colors.textPrimary)
        Text(formatIstDate(payment.createdAt), style = KitTheme.type.caption, color = colors.textSecondary)
        Text(
            strings.amountLine(formatRupees(payment.amount)),
            style = KitTheme.type.caption,
            color = colors.textSecondary,
        )
        KitButton(
            label = if (payment.status == AppListCmsPaymentsResponseItemsItemStatus.SUCCESS) {
                strings.invoiceButton
            } else {
                strings.detailsButton
            },
            onClick = { onOpen(payment.id) },
            variant = KitButtonVariant.Outline,
            size = KitButtonSize.Sm,
            modifier = Modifier.testTag("cms-today-details-${payment.id}"),
        )
    }
}

@Composable
private fun CashPickupSection(
    state: CmsUiState,
    strings: CmsMessageSet,
    onCodeChange: (String) -> Unit,
    onAmountChange: (String) -> Unit,
    onProceed: () -> Unit,
    onBack: () -> Unit,
    onRetryTpin: () -> Unit,
    onCheckPending: () -> Unit,
    onOtpChange: (String) -> Unit,
    onVerifyOtp: () -> Unit,
    onResendOtp: () -> Unit,
    onRestart: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val deposition = state.pickupDeposition
    val challenge = deposition?.challenge

    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(challenge?.challengeId, challenge?.resendAt, challenge?.expiresAt) {
        nowMs = System.currentTimeMillis()
        while (challenge != null) {
            delay(1000L)
            nowMs = System.currentTimeMillis()
        }
    }

    val resendAtMs = challenge?.let { parseIsoMillis(it.resendAt) } ?: 0L
    val expiresAtMs = challenge?.let { parseIsoMillis(it.expiresAt) } ?: 0L
    val cooldownSeconds = ((resendAtMs - nowMs) / 1000L).coerceAtLeast(0L).toInt()
    val expiresSeconds = ((expiresAtMs - nowMs) / 1000L).coerceAtLeast(0L).toInt()
    val busy = state.pickupQuoting || state.submitting || state.pickupVerifying || state.pickupResending

    KitCard(modifier = Modifier.fillMaxWidth().testTag("cms-pickup")) {
        if (deposition == null) {
            KitTextField(
                value = state.pickupCode,
                onValueChange = onCodeChange,
                label = strings.employeeIdLabel,
                placeholder = strings.employeeIdPlaceholder,
                error = state.pickupCodeError,
                enabled = state.pickupEmployee == null && state.pickupPendingKey == null && !busy,
                maxLength = 7,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                modifier = Modifier.testTag("cms-pickup-employee-input"),
            )

            if (state.pickupLookingUp) {
                Text(
                    text = strings.employeeLookupLabel,
                    style = KitTheme.type.small,
                    color = colors.textSecondary,
                    modifier = Modifier.testTag("cms-pickup-lookup"),
                )
            }

            state.pickupEmployee?.let { employee ->
                KitKeyValueList(
                    rows = listOf(
                        KitKeyValueRow(strings.employeeNameLabel, employee.name),
                        KitKeyValueRow(strings.employeeBranchLabel, employee.branch),
                        KitKeyValueRow(strings.employeeHubLabel, employee.hub),
                        KitKeyValueRow(strings.employeeStateLabel, employee.state),
                        KitKeyValueRow(strings.employeeMobileLabel, employee.maskedMobile),
                    ),
                    modifier = Modifier.testTag("cms-pickup-employee"),
                )

                AgentAmountField(
                    value = state.pickupAmount,
                    onValueChange = onAmountChange,
                    label = strings.pickupAmountLabel,
                    placeholder = strings.pickupAmountError,
                    error = state.pickupAmountError,
                    enabled = state.pickupPendingKey == null && !busy,
                    maxLength = 8,
                    modifier = Modifier.testTag("cms-pickup-amount-input"),
                )

                val rupees = CmsValidation.parsePickupRupees(state.pickupAmount)
                if (rupees != null) {
                    Text(
                        text = rememberAmountInWords(rupees * 100L),
                        style = KitTheme.type.caption,
                        color = colors.textSecondary,
                        modifier = Modifier.testTag("cms-pickup-amount-words"),
                    )
                }
            }

            if (state.pickupPendingKey != null) {
                KitAlertBanner(
                    severity = KitAlertSeverity.Warning,
                    message = strings.pickupCheckingStatus,
                    modifier = Modifier.testTag("cms-pickup-pending"),
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(spacing.sm),
            ) {
                if (state.pickupEmployee != null && state.pickupPendingKey == null) {
                    KitButton(
                        label = strings.pickupBackLabel,
                        onClick = onBack,
                        variant = KitButtonVariant.Outline,
                        enabled = !busy,
                        size = KitButtonSize.Sm,
                        modifier = Modifier.testTag("cms-pickup-back"),
                    )
                }
                if (state.pickupPendingKey != null) {
                    KitButton(
                        label = strings.checkStatus,
                        onClick = onCheckPending,
                        loading = state.pickupCheckingPending,
                        variant = KitButtonVariant.Outline,
                        size = KitButtonSize.Sm,
                        modifier = Modifier.testTag("cms-pickup-check-status"),
                    )
                    KitButton(
                        label = strings.pickupRetryTpinLabel,
                        onClick = onRetryTpin,
                        loading = state.submitting,
                        size = KitButtonSize.Sm,
                        modifier = Modifier.testTag("cms-pickup-retry"),
                    )
                } else {
                    KitButton(
                        label = strings.pickupProceedLabel,
                        onClick = onProceed,
                        loading = state.pickupQuoting || state.submitting,
                        enabled = !busy && !state.pickupLookingUp,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("cms-pickup-next"),
                    )
                }
            }
        } else if (deposition.status == AppGetCmsDepositionResponseStatus.FAILED) {
            KitAlertBanner(
                severity = KitAlertSeverity.Error,
                message = deposition.message.ifBlank { strings.pickupDeclined },
                modifier = Modifier.testTag("cms-pickup-declined"),
            )
            KitButton(
                label = strings.pickupRestartLabel,
                onClick = onRestart,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("cms-pickup-restart"),
            )
        } else if (challenge != null) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("cms-pickup-otp"),
                verticalArrangement = Arrangement.spacedBy(spacing.sm),
            ) {
                KitDigitInput(
                    value = state.pickupOtp,
                    onValueChange = onOtpChange,
                    length = 6,
                    label = strings.pickupOtpLabel,
                    error = state.pickupOtpError ?: if (expiresSeconds == 0) strings.pickupOtpExpired else null,
                    enabled = expiresSeconds > 0 && !busy && !state.pickupCheckingPending,
                    modifier = Modifier.testTag("cms-pickup-otp-input"),
                )
                Text(
                    text = strings.pickupAttemptsLeft(challenge.attemptsLeft),
                    style = KitTheme.type.caption,
                    color = colors.textSecondary,
                    modifier = Modifier.testTag("cms-pickup-otp-attempts"),
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(spacing.sm),
                ) {
                    KitButton(
                        label = strings.pickupVerifyOtp,
                        onClick = onVerifyOtp,
                        loading = state.pickupVerifying,
                        enabled = !busy && expiresSeconds > 0 && !state.pickupCheckingPending,
                        size = KitButtonSize.Sm,
                        modifier = Modifier.testTag("cms-pickup-otp-verify"),
                    )
                    KitButton(
                        label = when {
                            challenge.resendsLeft <= 0L -> strings.pickupResendLimit
                            cooldownSeconds > 0 -> strings.pickupResendIn(cooldownSeconds)
                            else -> strings.pickupResendOtp
                        },
                        onClick = onResendOtp,
                        loading = state.pickupResending,
                        variant = KitButtonVariant.Outline,
                        enabled = !busy && !state.pickupCheckingPending && cooldownSeconds == 0 && challenge.resendsLeft > 0L,
                        size = KitButtonSize.Sm,
                        modifier = Modifier.testTag("cms-pickup-otp-resend"),
                    )
                }
                if (expiresSeconds == 0 && challenge.resendsLeft <= 0L && !state.pickupCheckingPending) {
                    KitButton(
                        label = strings.pickupRestartLabel,
                        onClick = onRestart,
                        variant = KitButtonVariant.Outline,
                        modifier = Modifier.testTag("cms-pickup-restart"),
                    )
                }
            }
        }
    }
}

@Composable
fun CmsAmountScreen(
    state: CmsUiState,
    wallet: WalletBalance?,
    agentCode: String?,
    onBack: () -> Unit,
    onAmountChange: (String) -> Unit,
    onContinue: () -> Unit,
    onDismissOutcome: () -> Unit,
    sessionLocked: Boolean = false,
) {
    val colors = KitTheme.colors
    val strings = rememberCmsStrings()
    val ref = state.reference
    val rule = state.amountRule
    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.amountScreenTitle,
                onBack = onBack,
            )
        },
        bottomBar = {
            KitStickyBottomBar {
                KitButton(
                    label = strings.reviewAndConfirm,
                    onClick = onContinue,
                    loading = state.quoting,
                    busyLabel = strings.gettingQuote,
                    enabled = ref != null && rule != null && !state.quoting,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("cms-amount-continue"),
                )
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            if (ref == null || rule == null) {
                KitEmptyState(
                    title = strings.noReferenceTitle,
                    description = strings.noReferenceDesc,
                    actionLabel = strings.backButton,
                    onAction = onBack,
                    modifier = Modifier.testTag("cms-amount-empty"),
                )
            } else {
                val rows = buildList {
                    add(KitKeyValueRow(strings.billerLabel, ref.billerName))
                    add(KitKeyValueRow(strings.customerReferenceLabel, ref.reference))
                    ref.customerName?.let { add(KitKeyValueRow(strings.customerLabel, it)) }
                    ref.dueDate?.let { add(KitKeyValueRow(strings.dueDateLabel, it)) }
                    if (rule is CmsAmountRule.Fixed) {
                        add(KitKeyValueRow(strings.amountDueLabel, formatRupees(rule.amountPaise)))
                    }
                }
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                        KitKeyValueList(rows = rows)
                        if (wallet != null) {
                            WalletBalanceRow(
                                label = strings.availableToSpendLabel,
                                amountPaise = wallet.availablePaise,
                                sessionLocked = sessionLocked,
                                modifier = Modifier.testTag("cms-available-to-spend"),
                            )
                        }
                    }
                }

                if (rule is CmsAmountRule.Range) {
                    AgentAmountField(
                        value = state.amountInput,
                        onValueChange = onAmountChange,
                        label = strings.cashCollectedLabel,
                        error = state.amountError,
                        helperText = strings.amountRangeHint(formatRupees(rule.minPaise), formatRupees(rule.maxPaise)),
                        enabled = !state.quoting,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("cms-amount-input"),
                    )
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

@Composable
fun CmsConfirmScreen(
    state: CmsUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onConfirmPay: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberCmsStrings()
    val ref = state.reference
    val quote = state.quote
    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.reviewAndConfirm,
                onBack = onBack,
            )
        },
        bottomBar = {
            KitStickyBottomBar {
                KitButton(
                    label = strings.confirmCollection,
                    onClick = onConfirmPay,
                    loading = state.submitting,
                    busyLabel = strings.submitting,
                    enabled = ref != null && quote != null && !state.submitting,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("cms-confirm-pay"),
                )
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            if (ref == null || quote == null) {
                KitEmptyState(
                    title = strings.quoteUnavailableTitle,
                    description = strings.quoteUnavailableDesc,
                    actionLabel = strings.backButton,
                    onAction = onBack,
                    modifier = Modifier.testTag("cms-confirm-empty"),
                )
            } else {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    KitKeyValueList(
                        rows = listOf(
                            KitKeyValueRow(strings.billerLabel, ref.billerName),
                            KitKeyValueRow(strings.customerReferenceLabel, ref.reference),
                            KitKeyValueRow(strings.collectedAmountLabel, formatRupees(quote.amount)),
                            KitKeyValueRow(strings.serviceFeeLabel, formatRupees(quote.fee)),
                            KitKeyValueRow(strings.totalWalletDebitLabel, formatRupees(quote.total)),
                        ),
                    )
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

@Composable
fun CmsPendingScreen(
    state: CmsUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onCheckStatus: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberCmsStrings()
    val pending = state.pending
    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.pendingScreenTitle,
                onBack = onBack,
            )
        },
        bottomBar = {
            KitStickyBottomBar {
                KitButton(
                    label = strings.checkStatus,
                    onClick = onCheckStatus,
                    loading = pending?.checking == true,
                    busyLabel = strings.checking,
                    enabled = pending != null && !pending.checking,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("cms-check-status"),
                )
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            KitCard(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(strings.title, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                    KitStatusPill(status = KitStatus.Pending, label = strings.pendingBadge)
                }
                Text(
                    text = pending?.message ?: strings.pendingDefaultMessage,
                    style = KitTheme.type.body,
                    color = colors.textSecondary,
                )
                pending?.paymentId?.let { id ->
                    KitKeyValueList(rows = listOf(KitKeyValueRow(strings.paymentIdLabel, id)))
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

@Composable
fun CmsReceiptScreen(
    state: CmsUiState,
    onDone: () -> Unit,
    onRaiseComplaint: ((String?) -> Unit)? = null,
) {
    val context = LocalContext.current
    val strings = rememberCmsStrings()
    val agentStrings = rememberAgentStrings()
    val receipt = state.receipt
    Scaffold(
        containerColor = KitTheme.colors.background,
        topBar = {
            KitTopAppBar(
                title = agentStrings.receiptNeutralTitle,
                onBack = onDone,
            )
        },
    ) { padding ->
        if (receipt == null) {
            KitEmptyState(
                title = strings.receiptUnavailable,
                modifier = Modifier
                    .padding(padding)
                    .testTag("cms-receipt-empty"),
            )
        } else {
            ReceiptScreen(
                receipt = receipt,
                onShare = { shareReceipt(context, createReceiptImageUri(context, receipt)) },
                onDone = onDone,
                onRaiseComplaint = onRaiseComplaint?.let { cb -> { cb(receipt.reference) } },
                modifier = Modifier.padding(padding),
            )
        }
    }
}

@Composable
fun CmsReportsScreen(
    state: CmsUiState,
    onBack: () -> Unit,
    onRangeChange: (CmsReportRange) -> Unit,
    onRetry: () -> Unit,
    onLoadMore: () -> Unit,
    onSelectPayment: (String) -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberCmsStrings()
    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.reportsTitle,
                onBack = onBack,
                actions = {
                    KitIconButton(
                        icon = Icons.Filled.Refresh,
                        contentDescription = strings.refresh,
                        onClick = onRetry,
                        modifier = Modifier.testTag("cms-reports-refresh"),
                    )
                },
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            KitSegmentedTabs(
                tabs = CmsReportRange.entries,
                selected = state.reportRange,
                onSelect = onRangeChange,
                tabLabel = { range -> strings.reportRangeLabel(range) },
                tabTestTag = { range -> "cms-reports-range-${range.id}" },
                scrollable = true,
                modifier = Modifier.padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.sm),
            )
            ReportList(
                rows = state.reports,
                loading = state.reportsLoading,
                error = state.reportsError,
                endReached = state.reportsNextCursor == null,
                onRetry = onRetry,
                onLoadMore = onLoadMore,
                onRowClick = { row -> onSelectPayment(row.id) },
                onInvoice = { row -> if (row.status == ReceiptStatus.SUCCESS) onSelectPayment(row.id) },
                emptyAction = {
                    KitButton(label = strings.refresh, onClick = onRetry, variant = KitButtonVariant.Outline)
                },
                modifier = Modifier.weight(1f),
            )
        }
    }
}
