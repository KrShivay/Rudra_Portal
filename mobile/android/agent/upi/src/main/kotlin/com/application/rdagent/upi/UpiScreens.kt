package com.application.rdagent.upi

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberUpdatedState
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardType
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppListUpiCollectionsResponseItemsItemStatus
import com.application.rdagent.common.ui.AgentAmountFieldWithPresets
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.DEFAULT_AMOUNT_PRESETS_RUPEES
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.ReceiptAudience
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReceiptRow
import com.application.rdagent.common.ui.ReceiptScreen
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.rememberAmountInWords
import com.application.rdagent.common.ui.createReceiptImageUri
import com.application.rdagent.common.ui.formatRupees
import com.application.rdagent.common.ui.rememberAgentStrings
import com.application.rdagent.common.ui.shareReceipt
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitCheckbox
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitStickyBottomBar
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.formatIstDateTime
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
import dev.rd.kit.ui.theme.KitTheme
import java.time.Instant
import kotlinx.coroutines.delay

@Composable
fun UpiHomeScreen(
    state: UpiUiState,
    wallet: WalletBalance?,
    agentCode: String?,
    onBack: () -> Unit,
    onSelectTab: (UpiTab) -> Unit,
    onRetryLimits: () -> Unit,
    onMobileChange: (String) -> Unit,
    onAmountChange: (String) -> Unit,
    onQuickAmountSelect: (Long) -> Unit,
    onReview: () -> Unit,
    onResumePending: () -> Unit,
    onDismissPendingBanner: () -> Unit,
    onRetryHistory: () -> Unit,
    onFilterHistory: (AppListUpiCollectionsResponseItemsItemStatus?) -> Unit,
    onLoadMoreHistory: () -> Unit,
    onOpenHistoryItem: (UpiCollectionView) -> Unit,
    onRetryDynamicQrLimits: () -> Unit = {},
    onDynamicQrAmountChange: (String) -> Unit = {},
    onDynamicQrQuickAmount: (Long) -> Unit = {},
    onSubmitDynamicQr: () -> Unit = {},
    onDismissOutcome: () -> Unit,
) {
    val upiStrings = rememberUpiStrings()
    Scaffold(
        topBar = { KitTopAppBar(title = upiStrings.screenTitle, onBack = onBack) },
        bottomBar = {
            when {
                state.tab == UpiTab.WITHDRAW && state.limits != null -> {
                    KitStickyBottomBar {
                        KitButton(
                            label = upiStrings.reviewAction,
                            loading = state.quoting,
                            busyLabel = upiStrings.checkingBusyLabel,
                            onClick = onReview,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("upi-review"),
                        )
                    }
                }
                state.tab == UpiTab.DYNAMIC_QR && state.dynamicQrLimits != null -> {
                    KitStickyBottomBar {
                        KitButton(
                            label = upiStrings.continueToTpin,
                            loading = state.submitting,
                            busyLabel = upiStrings.generatingQrBusyLabel,
                            onClick = onSubmitDynamicQr,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("upi-dynamic-qr-submit"),
                        )
                    }
                }
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.sm),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                wallet?.let {
                    MaskedBalance(
                        amountPaise = it.availablePaise,
                        onRefresh = {},
                        label = upiStrings.availableBalanceLabel,
                        textStyle = KitTheme.type.small,
                    )
                }
                KitSegmentedTabs(
                    tabs = listOf(UpiTab.WITHDRAW, UpiTab.DYNAMIC_QR, UpiTab.HISTORY),
                    selected = state.tab,
                    onSelect = onSelectTab,
                    tabLabel = { tab ->
                        when (tab) {
                            UpiTab.WITHDRAW -> upiStrings.tabWithdraw
                            UpiTab.DYNAMIC_QR -> upiStrings.tabDynamicQr
                            UpiTab.HISTORY -> upiStrings.tabHistory
                        }
                    },
                    tabTestTag = { tab -> "upi-tab-${tab.name.lowercase()}" },
                )
            }

            when (state.tab) {
                UpiTab.WITHDRAW -> UpiWithdrawContent(
                    state = state,
                    upiStrings = upiStrings,
                    onRetryLimits = onRetryLimits,
                    onMobileChange = onMobileChange,
                    onAmountChange = onAmountChange,
                    onQuickAmountSelect = onQuickAmountSelect,
                    onResumePending = onResumePending,
                    onDismissPendingBanner = onDismissPendingBanner,
                )
                UpiTab.DYNAMIC_QR -> UpiDynamicQrContent(
                    state = state,
                    upiStrings = upiStrings,
                    onRetryLimits = onRetryDynamicQrLimits,
                    onAmountChange = onDynamicQrAmountChange,
                    onQuickAmountSelect = onDynamicQrQuickAmount,
                )
                UpiTab.HISTORY -> UpiHistoryContent(
                    state = state,
                    upiStrings = upiStrings,
                    onRetryHistory = onRetryHistory,
                    onFilterHistory = onFilterHistory,
                    onLoadMoreHistory = onLoadMoreHistory,
                    onOpenHistoryItem = onOpenHistoryItem,
                )
            }
        }
    }

    state.outcomeDialog?.let { dialog ->
        AgentOutcomeDialog(
            status = dialog.status,
            title = dialog.title,
            message = dialog.message,
            onClose = onDismissOutcome,
            support = SupportDetails(
                agentCode = agentCode,
                requestId = dialog.requestId,
            ),
        )
    }
}

@Composable
private fun UpiDynamicQrContent(
    state: UpiUiState,
    upiStrings: UpiMessageSet,
    onRetryLimits: () -> Unit,
    onAmountChange: (String) -> Unit,
    onQuickAmountSelect: (Long) -> Unit,
) {
    val limits = state.dynamicQrLimits
    when {
        state.loadingDynamicQrLimits && limits == null -> {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(KitTheme.spacing.lg)
                    .testTag("upi-dynamic-qr-error"),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
            ) {
                KitSkeletonCard()
                KitSkeletonCard()
            }
        }
        state.dynamicQrLimitsError != null && limits == null -> {
            KitErrorState(
                title = upiStrings.dynamicQrUnavailableTitle,
                message = state.dynamicQrLimitsError,
                retryLabel = upiStrings.retryAction,
                onRetry = onRetryLimits,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(KitTheme.spacing.lg)
                    .testTag("upi-dynamic-qr-error"),
            )
        }
        limits != null -> {
            val paise = UpiValidation.parseRupeesToPaise(state.dynamicQrAmountInput)
            val payable = paise?.let { it + limits.fee }
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(KitTheme.spacing.lg),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
            ) {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        Text(
                            text = upiStrings.dynamicQrSectionTitle,
                            style = KitTheme.type.sectionTitle,
                            color = KitTheme.colors.textPrimary,
                        )
                        AgentAmountFieldWithPresets(
                            value = state.dynamicQrAmountInput,
                            onValueChange = onAmountChange,
                            label = upiStrings.amountLabel,
                            fieldModifier = Modifier.testTag("upi-dynamic-qr-amount"),
                            placeholder = upiStrings.dynamicQrAmountPlaceholder,
                            helperText = upiStrings.dynamicQrAmountHelper(
                                formatRupees(limits.minAmount),
                                formatRupees(limits.maxAmount),
                                formatRupees(limits.fee),
                            ),
                            error = state.dynamicQrAmountError,
                            enabled = !state.submitting,
                            presetsRupees = DEFAULT_AMOUNT_PRESETS_RUPEES,
                            maxPaise = limits.maxAmount,
                            onPresetSelected = onQuickAmountSelect,
                        )
                        if (paise != null && payable != null) {
                            KitDivider()
                            KitKeyValueList(
                                rows = listOf(
                                    KitKeyValueRow(upiStrings.principalLabel, formatRupees(paise)),
                                    KitKeyValueRow(upiStrings.feeLabel, formatRupees(limits.fee)),
                                    KitKeyValueRow(upiStrings.customerPaysLabel, formatRupees(payable)),
                                ),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun UpiWithdrawContent(
    state: UpiUiState,
    upiStrings: UpiMessageSet,
    onRetryLimits: () -> Unit,
    onMobileChange: (String) -> Unit,
    onAmountChange: (String) -> Unit,
    onQuickAmountSelect: (Long) -> Unit,
    onResumePending: () -> Unit,
    onDismissPendingBanner: () -> Unit,
) {
    val formFocus = rememberKitFormFocusState("mobile", "amount", "consent")
    val errorMap = remember(state.fieldErrors) {
        mapOf(
            "mobile" to state.fieldErrors.mobile,
            "amount" to state.fieldErrors.amount,
            "consent" to state.fieldErrors.consent,
        )
    }
    KitScrollToFirstErrorEffect(errors = errorMap, formState = formFocus)
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .testTag("upi-home-list"),
        contentPadding = PaddingValues(KitTheme.spacing.lg),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
    ) {
        if (state.availablePendingRecord != null) {
            item {
                KitAlertBanner(
                    severity = KitAlertSeverity.Warning,
                    title = upiStrings.pendingBannerTitle,
                    message = upiStrings.pendingBannerMessage,
                    actionLabel = upiStrings.resumeAction,
                    onAction = onResumePending,
                )
            }
        }

        when {
            state.loadingLimits -> {
                item { KitSkeletonCard() }
                item { KitSkeletonCard() }
            }
            state.limitsError != null -> {
                item {
                    KitErrorState(
                        title = upiStrings.withdrawUnavailableTitle,
                        message = state.limitsError,
                        retryLabel = upiStrings.retryAction,
                        onRetry = onRetryLimits,
                    )
                }
            }
            state.limits != null -> {
                val limits = state.limits
                val remaining = (limits.dailyMax - limits.dailyUsed).coerceAtLeast(0L)
                val maxPaise = minOf(limits.maxAmount, remaining)
                val presetsRupees = limits.quickAmounts.map { it / 100L }.filter { it > 0L }
                item {
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        KitTextField(
                            value = state.customerMobile,
                            onValueChange = onMobileChange,
                            label = upiStrings.customerMobileLabel,
                            placeholder = upiStrings.customerMobilePlaceholder,
                            helperText = upiStrings.customerMobileHelper,
                            error = state.fieldErrors.mobile,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.kitFormField(formFocus, "mobile").testTag("upi-mobile-field"),
                        )
                        AgentAmountFieldWithPresets(
                            value = state.amountInput,
                            onValueChange = onAmountChange,
                            label = upiStrings.amountLabel,
                            fieldModifier = Modifier.kitFormField(formFocus, "amount").testTag("upi-amount-field"),
                            placeholder = upiStrings.withdrawAmountPlaceholder,
                            helperText = upiStrings.withdrawAmountHelper(
                                formatRupees(limits.minAmount),
                                formatRupees(limits.maxAmount),
                                formatRupees(remaining),
                                formatRupees(limits.step),
                                (limits.qrValiditySeconds / 60L).coerceAtLeast(1L),
                            ),
                            error = state.fieldErrors.amount,
                            enabled = !state.quoting,
                            presetsRupees = presetsRupees,
                            maxPaise = maxPaise,
                            onPresetSelected = { rupees -> onQuickAmountSelect(rupees * 100L) },
                        )
                        state.quoteError?.let { err ->
                            KitAlertBanner(
                                severity = KitAlertSeverity.Error,
                                title = upiStrings.quoteErrorTitle,
                                message = err,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun UpiConfirmScreen(
    state: UpiUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onConsentChange: (Boolean) -> Unit,
    onGenerateQr: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val quote = state.quote
    val upiStrings = rememberUpiStrings()
    Scaffold(
        topBar = { KitTopAppBar(title = upiStrings.confirmScreenTitle, onBack = onBack) },
        bottomBar = {
            if (quote != null) {
                KitStickyBottomBar {
                    KitButton(
                        label = upiStrings.generateQrAction,
                        loading = state.submitting,
                        busyLabel = upiStrings.generatingQrBusyLabel,
                        enabled = state.consent && !state.submitting,
                        onClick = onGenerateQr,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("upi-generate-qr"),
                    )
                }
            }
        },
    ) { padding ->
        if (quote == null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(KitTheme.spacing.lg),
            ) {
                KitEmptyState(title = upiStrings.noQuoteTitle, description = upiStrings.noQuoteDescription)
            }
        } else {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .verticalScroll(rememberScrollState())
                    .padding(KitTheme.spacing.lg),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
            ) {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = formatRupees(quote.payable),
                        style = KitTheme.type.numeric,
                        color = KitTheme.colors.textPrimary,
                    )
                    val words = rememberAmountInWords(quote.payable)
                    if (words.isNotEmpty()) {
                        Text(
                            text = words,
                            style = KitTheme.type.caption,
                            color = KitTheme.colors.textSecondary,
                        )
                    }
                    KitDivider()
                    KitKeyValueList(
                        rows = listOf(
                            KitKeyValueRow(upiStrings.customerMobileRowLabel, state.customerMobile),
                            KitKeyValueRow(upiStrings.cashToGiveLabel, formatRupees(quote.amount)),
                            KitKeyValueRow(upiStrings.customerFeeLabel, formatRupees(quote.fee)),
                            KitKeyValueRow(upiStrings.customerPaysOnQrLabel, formatRupees(quote.payable)),
                            KitKeyValueRow(upiStrings.commissionLabel, formatRupees(quote.commission)),
                            KitKeyValueRow(upiStrings.walletCreditLabel, formatRupees(quote.walletCredit)),
                        ),
                    )
                }

                KitCard(modifier = Modifier.fillMaxWidth()) {
                    KitCheckbox(
                        checked = state.consent,
                        onCheckedChange = onConsentChange,
                        label = upiStrings.confirmConsentLabel(formatRupees(quote.payable), formatRupees(quote.fee)),
                        enabled = !state.submitting,
                        modifier = Modifier.testTag("upi-consent-checkbox"),
                    )
                    state.fieldErrors.consent?.let { err ->
                        Text(
                            text = err,
                            style = KitTheme.type.caption,
                            color = KitTheme.colors.error,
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
            support = SupportDetails(
                agentCode = agentCode,
                requestId = dialog.requestId,
            ),
        )
    }
}

@Composable
fun UpiQrPanelScreen(
    state: UpiUiState,
    onBack: () -> Unit,
    onRefreshStatus: () -> Unit,
    onCancelQr: () -> Unit,
    onRetryDynamicQr: () -> Unit = {},
    onViewReceipt: () -> Unit,
    onDone: () -> Unit,
) {
    val collection = state.activeCollection
    val upiStrings = rememberUpiStrings()

    var nowMillis by remember { mutableLongStateOf(System.currentTimeMillis()) }
    val expiresMillis = remember(collection?.expiresAt) {
        collection?.expiresAt?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }
    }

    // Countdown ticker & automatic status polling (3s pending, 5s expired up to +60s)
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val latestRefresh by rememberUpdatedState(onRefreshStatus)
    LaunchedEffect(lifecycle, collection?.id, collection?.status, expiresMillis) {
        if (collection == null) return@LaunchedEffect
        val status = collection.status
        if (status != "pending" && status != "expired") return@LaunchedEffect
        val deadline = (expiresMillis ?: System.currentTimeMillis()) + 60_000L
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (System.currentTimeMillis() < deadline) {
                nowMillis = System.currentTimeMillis()
                val delayMs = if (status == "pending") 3_000L else 5_000L
                delay(delayMs)
                latestRefresh()
            }
        }
    }

    LaunchedEffect(collection?.status) {
        if (collection?.status == "pending") {
            while (true) {
                nowMillis = System.currentTimeMillis()
                delay(1_000L)
            }
        }
    }

    Scaffold(
        topBar = { KitTopAppBar(title = upiStrings.qrScreenTitle, onBack = onBack) },
    ) { padding ->
        if (collection == null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(KitTheme.spacing.lg),
            ) {
                KitEmptyState(title = upiStrings.noActiveCollectionTitle)
            }
        } else {
            val remainingSec = ((expiresMillis ?: nowMillis) - nowMillis).coerceAtLeast(0L) / 1000L
            val status = collection.status
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .verticalScroll(rememberScrollState())
                    .padding(KitTheme.spacing.lg)
                    .testTag("upi-qr-panel"),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
            ) {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = formatRupees(collection.payable),
                            style = KitTheme.type.numeric,
                            color = KitTheme.colors.textPrimary,
                        )
                        KitStatusPill(
                            status = UpiValidation.toKitStatus(status),
                            label = UpiValidation.statusLabel(status, upiStrings),
                        )
                    }

                    if (status == "pending") {
                        val clock = "${remainingSec / 60}:${(remainingSec % 60).toString().padStart(2, '0')}"
                        Text(
                            text = if (remainingSec > 0) upiStrings.expiresIn(clock) else upiStrings.qrValidityEnded,
                            style = KitTheme.type.bodyMedium,
                            color = if (remainingSec <= 20) KitTheme.colors.warning else KitTheme.colors.textSecondary,
                        )
                        if (remainingSec > 0L) {
                            KitAlertBanner(
                                severity = if (collection.isDynamicQr) KitAlertSeverity.Info else KitAlertSeverity.Warning,
                                title = if (collection.isDynamicQr) upiStrings.dynamicWaitingBannerTitle else upiStrings.withdrawalWaitingBannerTitle,
                                message = if (collection.isDynamicQr) upiStrings.dynamicWaitingBannerDetail else upiStrings.withdrawalWaitingBannerDetail,
                                modifier = Modifier.testTag("upi-qr-waiting-banner"),
                            )
                            KitDivider()
                            UpiQrCode(
                                payload = collection.qrPayload,
                                modifier = Modifier
                                    .align(Alignment.CenterHorizontally)
                                    .testTag("upi-qr-code"),
                            )
                        } else {
                            KitAlertBanner(
                                severity = KitAlertSeverity.Warning,
                                title = upiStrings.qrValidityEnded,
                                message = upiStrings.qrExpiredAlert,
                                modifier = Modifier.testTag("upi-qr-expired-banner"),
                            )
                            KitButton(
                                label = upiStrings.generateNewQrAction,
                                onClick = if (collection.isDynamicQr) onRetryDynamicQr else onDone,
                                loading = state.submitting,
                                size = KitButtonSize.Sm,
                                modifier = Modifier.fillMaxWidth().testTag("upi-qr-retry"),
                            )
                        }
                    } else {
                        val title = UpiValidation.outcomeTitle(status, collection.amount, collection.isDynamicQr, upiStrings)
                        val detail = UpiValidation.outcomeDetail(
                            status = status,
                            walletCreditPaise = collection.walletCredit,
                            payablePaise = collection.payable,
                            reasonMessage = collection.reasonMessage,
                            backendMessage = collection.message,
                            isDynamicQr = collection.isDynamicQr,
                            strings = upiStrings,
                        )
                        val severity = when (status) {
                            "success" -> KitAlertSeverity.Success
                            "failed" -> KitAlertSeverity.Error
                            "expired", "late_refunded", "late_credited" -> KitAlertSeverity.Warning
                            else -> KitAlertSeverity.Info
                        }
                        if (title != null || detail != null) {
                            KitAlertBanner(
                                severity = severity,
                                title = title ?: UpiValidation.statusLabel(status, upiStrings),
                                message = detail ?: "",
                            )
                        }
                    }

                    KitDivider()
                    KitKeyValueList(
                        rows = buildList {
                            if (collection.customerMobile.isNotBlank()) {
                                add(KitKeyValueRow(upiStrings.customerMobileRowLabel, collection.customerMobile))
                            }
                            add(
                                KitKeyValueRow(
                                    if (collection.isDynamicQr) upiStrings.principalLabel else upiStrings.cashToGiveLabel,
                                    formatRupees(collection.amount),
                                ),
                            )
                            add(KitKeyValueRow(upiStrings.customerPaysLabel, formatRupees(collection.payable)))
                            collection.utr?.let { add(KitKeyValueRow(upiStrings.upiReferenceLabel, it)) }
                        },
                    )
                }

                state.pollingError?.let { err ->
                    KitAlertBanner(
                        severity = KitAlertSeverity.Warning,
                        title = upiStrings.pollingErrorTitle,
                        message = err,
                    )
                }
                state.cancelError?.let { err ->
                    KitAlertBanner(
                        severity = KitAlertSeverity.Error,
                        title = upiStrings.cancelErrorTitle,
                        message = err,
                    )
                }

                if (status == "pending") {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                    ) {
                        KitButton(
                            label = upiStrings.checkStatusAction,
                            variant = KitButtonVariant.Secondary,
                            leadingIcon = Icons.Filled.Refresh,
                            loading = state.checkingStatus,
                            busyLabel = upiStrings.checkingBusyLabel,
                            onClick = onRefreshStatus,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("upi-check-status"),
                        )
                        KitButton(
                            label = upiStrings.cancelQrAction,
                            variant = KitButtonVariant.Text,
                            loading = state.cancelling,
                            busyLabel = upiStrings.cancellingBusyLabel,
                            onClick = onCancelQr,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("upi-cancel-qr"),
                        )
                    }
                } else {
                    if (status == "success") {
                        KitButton(
                            label = upiStrings.viewReceiptAction,
                            onClick = onViewReceipt,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("upi-view-receipt"),
                        )
                    }
                    KitButton(
                        label = when {
                            status != "success" -> upiStrings.startAgain
                            collection.isDynamicQr -> upiStrings.newCollection
                            else -> upiStrings.newWithdrawal
                        },
                        variant = if (status == "success") KitButtonVariant.Secondary else KitButtonVariant.Primary,
                        onClick = onDone,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("upi-qr-done"),
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun UpiHistoryContent(
    state: UpiUiState,
    upiStrings: UpiMessageSet,
    onRetryHistory: () -> Unit,
    onFilterHistory: (AppListUpiCollectionsResponseItemsItemStatus?) -> Unit,
    onLoadMoreHistory: () -> Unit,
    onOpenHistoryItem: (UpiCollectionView) -> Unit,
) {
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .testTag("upi-history-list"),
        contentPadding = PaddingValues(KitTheme.spacing.lg),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
    ) {
        item {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
            ) {
                val filters: List<Pair<AppListUpiCollectionsResponseItemsItemStatus?, String>> = listOf(
                    null to upiStrings.filterAll,
                    AppListUpiCollectionsResponseItemsItemStatus.PENDING to upiStrings.filterWaiting,
                    AppListUpiCollectionsResponseItemsItemStatus.SUCCESS to upiStrings.filterPaid,
                    AppListUpiCollectionsResponseItemsItemStatus.FAILED to upiStrings.filterFailed,
                    AppListUpiCollectionsResponseItemsItemStatus.EXPIRED to upiStrings.filterExpired,
                    AppListUpiCollectionsResponseItemsItemStatus.CANCELLED to upiStrings.filterCancelled,
                )
                filters.forEach { (filterStatus, label) ->
                    FilterChip(
                        selected = state.historyStatusFilter == filterStatus,
                        onClick = { onFilterHistory(filterStatus) },
                        label = { Text(label) },
                        modifier = Modifier.testTag(
                            "upi-history-filter-${filterStatus?.name?.lowercase() ?: "all"}",
                        ),
                    )
                }
            }
        }

        when {
            state.loadingHistory && state.historyItems.isEmpty() -> {
                item { KitSkeletonCard() }
                item { KitSkeletonCard() }
            }
            state.historyError != null && state.historyItems.isEmpty() -> {
                item {
                    KitErrorState(
                        title = upiStrings.historyUnavailableTitle,
                        message = state.historyError,
                        retryLabel = upiStrings.retryAction,
                        onRetry = onRetryHistory,
                        modifier = Modifier.testTag("upi-history-error"),
                    )
                }
            }
            state.historyItems.isEmpty() -> {
                item {
                    KitEmptyState(
                        title = upiStrings.historyEmptyTitle,
                        description = upiStrings.historyEmptyDescription,
                        modifier = Modifier.testTag("upi-history-empty"),
                    )
                }
            }
            else -> {
                items(state.historyItems, key = { it.id }) { item ->
                    KitCard(
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("upi-history-row-${item.id}"),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = formatRupees(item.amount),
                                style = KitTheme.type.sectionTitle,
                                color = KitTheme.colors.textPrimary,
                            )
                            KitStatusPill(
                                status = UpiValidation.toKitStatus(item.status),
                                label = UpiValidation.statusLabel(item.status, upiStrings),
                            )
                        }
                        Text(
                            text = if (item.kind == "dynamic_qr") {
                                upiStrings.historyDynamicQrLabel
                            } else {
                                upiStrings.historyWithdrawalRowLabel(item.customerMobile)
                            },
                            style = KitTheme.type.body,
                            color = KitTheme.colors.textPrimary,
                        )
                        val timeMillis = runCatching { Instant.parse(item.createdAt).toEpochMilli() }.getOrNull()
                        Text(
                            text = buildString {
                                if (timeMillis != null) append(formatIstDateTime(timeMillis))
                                if (!item.utr.isNullOrBlank()) {
                                    if (isNotEmpty()) append(" · ")
                                    append("UTR ${item.utr}")
                                }
                            },
                            style = KitTheme.type.caption,
                            color = KitTheme.colors.textSecondary,
                        )
                        KitButton(
                            label = when (item.status) {
                                "pending" -> upiStrings.historyOpenQrAction
                                "success" -> upiStrings.historyReceiptAction
                                else -> upiStrings.historyDetailsAction
                            },
                            variant = KitButtonVariant.Secondary,
                            size = KitButtonSize.Sm,
                            onClick = { onOpenHistoryItem(item) },
                            modifier = Modifier.testTag("upi-history-item-action-${item.id}"),
                        )
                    }
                }
                if (state.historyNextCursor != null) {
                    item {
                        KitButton(
                            label = upiStrings.loadMoreAction,
                            variant = KitButtonVariant.Secondary,
                            loading = state.loadingHistory,
                            onClick = onLoadMoreHistory,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("upi-history-load-more"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun UpiReceiptScreen(
    collection: UpiCollectionView?,
    onBack: () -> Unit,
    onDone: () -> Unit,
    onRaiseComplaint: ((String) -> Unit)? = null,
) {
    val context = LocalContext.current
    val upiStrings = rememberUpiStrings()
    val agentStrings = rememberAgentStrings()
    Scaffold(
        topBar = { KitTopAppBar(title = upiStrings.receiptScreenTitle, onBack = onBack) },
    ) { padding ->
        if (collection == null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(KitTheme.spacing.lg),
            ) {
                KitEmptyState(
                    title = upiStrings.noReceiptTitle,
                    modifier = Modifier.testTag("upi-receipt-empty"),
                )
            }
        } else {
            val timestampIso = collection.completedAt ?: collection.updatedAt
            val occurredMillis = remember(timestampIso) {
                runCatching { Instant.parse(timestampIso).toEpochMilli() }
                    .getOrElse { System.currentTimeMillis() }
            }
            val status = when (collection.status) {
                "success", "late_credited" -> ReceiptStatus.SUCCESS
                "pending" -> ReceiptStatus.PENDING
                else -> ReceiptStatus.FAILED
            }
            val model = ReceiptModel(
                title = agentStrings.receiptNeutralTitle,
                status = status,
                amountPaise = collection.amount,
                rows = buildList {
                    add(
                        ReceiptRow(
                            "service",
                            upiStrings.serviceRowLabel,
                            if (collection.isDynamicQr) upiStrings.serviceDynamicQrValue else upiStrings.serviceWithdrawValue,
                        ),
                    )
                    if (collection.customerMobile.isNotBlank()) {
                        add(ReceiptRow("customerMobile", upiStrings.customerMobileRowLabel, collection.customerMobile))
                    }
                    add(ReceiptRow("fee", upiStrings.customerFeeLabel, formatRupees(collection.fee)))
                    add(ReceiptRow("payable", upiStrings.paidByCustomerLabel, formatRupees(collection.payable)))
                    add(
                        ReceiptRow(
                            "commission",
                            upiStrings.commissionLabel,
                            formatRupees(collection.commission),
                            audience = ReceiptAudience.Agent,
                        ),
                    )
                    add(
                        ReceiptRow(
                            "walletCredit",
                            upiStrings.walletCreditLabel,
                            formatRupees(collection.walletCredit ?: 0L),
                            audience = ReceiptAudience.Agent,
                        ),
                    )
                    collection.utr?.let { add(ReceiptRow("utr", upiStrings.upiReferenceLabel, it)) }
                },
                reference = collection.id,
                occurredAtMillis = occurredMillis,
                message = collection.message ?: collection.reasonMessage,
            )
            ReceiptScreen(
                receipt = model,
                strings = agentStrings,
                statusLabel = UpiValidation.statusLabel(collection.status, upiStrings),
                onShare = {
                    shareReceipt(
                        context,
                        createReceiptImageUri(context, model, strings = agentStrings),
                        chooserTitle = agentStrings.shareReceiptChooser,
                    )
                },
                onDone = onDone,
                onRaiseComplaint = onRaiseComplaint?.let { cb -> { cb(collection.id) } },
                modifier = Modifier.padding(padding),
            )
        }
    }
}
