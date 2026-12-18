package com.application.rdagent.upi

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardType
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetUpiLimitsResponse
import com.application.rdagent.common.api.generated.AppListUpiCollectionsResponseItemsItemStatus
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.ReceiptAudience
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReceiptRow
import com.application.rdagent.common.ui.ReceiptScreen
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.amountInWords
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
import dev.rd.kit.ui.components.KitSnackbarHost
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitStickyBottomBar
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.formatIstDateTime
import dev.rd.kit.ui.theme.KitTheme
import java.time.Instant
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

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
    Scaffold(
        topBar = { KitTopAppBar(title = "UPI", onBack = onBack) },
        bottomBar = {
            when {
                state.tab == UpiTab.WITHDRAW && state.limits != null -> {
                    KitStickyBottomBar {
                        KitButton(
                            label = "Review",
                            loading = state.quoting,
                            busyLabel = "Checking…",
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
                            label = "Continue to TPIN",
                            loading = state.submitting,
                            busyLabel = "Generating QR…",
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
                        label = "Available balance:",
                        textStyle = KitTheme.type.small,
                    )
                }
                KitSegmentedTabs(
                    tabs = listOf(UpiTab.WITHDRAW, UpiTab.DYNAMIC_QR, UpiTab.HISTORY),
                    selected = state.tab,
                    onSelect = onSelectTab,
                    tabLabel = { tab ->
                        when (tab) {
                            UpiTab.WITHDRAW -> "Withdraw"
                            UpiTab.DYNAMIC_QR -> "Dynamic QR"
                            UpiTab.HISTORY -> "History"
                        }
                    },
                )
            }

            when (state.tab) {
                UpiTab.WITHDRAW -> UpiWithdrawContent(
                    state = state,
                    onRetryLimits = onRetryLimits,
                    onMobileChange = onMobileChange,
                    onAmountChange = onAmountChange,
                    onQuickAmountSelect = onQuickAmountSelect,
                    onResumePending = onResumePending,
                    onDismissPendingBanner = onDismissPendingBanner,
                )
                UpiTab.DYNAMIC_QR -> UpiDynamicQrContent(
                    state = state,
                    onRetryLimits = onRetryDynamicQrLimits,
                    onAmountChange = onDynamicQrAmountChange,
                    onQuickAmountSelect = onDynamicQrQuickAmount,
                )
                UpiTab.HISTORY -> UpiHistoryContent(
                    state = state,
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
    onRetryLimits: () -> Unit,
    onAmountChange: (String) -> Unit,
    onQuickAmountSelect: (Long) -> Unit,
) {
    val limits = state.dynamicQrLimits
    when {
        state.loadingDynamicQrLimits && limits == null -> {
            Column(
                modifier = Modifier.fillMaxSize().padding(KitTheme.spacing.lg),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
            ) {
                KitSkeletonCard()
                KitSkeletonCard()
            }
        }
        state.dynamicQrLimitsError != null && limits == null -> {
            KitErrorState(
                title = "Dynamic QR unavailable",
                message = state.dynamicQrLimitsError,
                retryLabel = "Retry",
                onRetry = onRetryLimits,
                modifier = Modifier.fillMaxSize().padding(KitTheme.spacing.lg),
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
                            text = "Merchant Dynamic QR",
                            style = KitTheme.type.sectionTitle,
                            color = KitTheme.colors.textPrimary,
                        )
                        KitTextField(
                            value = state.dynamicQrAmountInput,
                            onValueChange = onAmountChange,
                            label = "Amount (₹)",
                            placeholder = "Enter amount",
                            helperText = "Limits: ${formatRupees(limits.minAmount)} – ${formatRupees(limits.maxAmount)} · Flat fee ${formatRupees(limits.fee)}",
                            error = state.dynamicQrAmountError,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            singleLine = true,
                            modifier = Modifier.testTag("upi-dynamic-qr-amount"),
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                        ) {
                            listOf(100L, 500L, 1_000L, 2_000L, 5_000L).forEach { amt ->
                                FilterChip(
                                    selected = state.dynamicQrAmountInput == amt.toString(),
                                    onClick = { onQuickAmountSelect(amt) },
                                    label = { Text("₹$amt") },
                                )
                            }
                        }
                        if (paise != null && payable != null) {
                            KitDivider()
                            KitKeyValueList(
                                rows = listOf(
                                    KitKeyValueRow("Principal", formatRupees(paise)),
                                    KitKeyValueRow("Fee", formatRupees(limits.fee)),
                                    KitKeyValueRow("Customer pays", formatRupees(payable)),
                                ),
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun UpiWithdrawContent(
    state: UpiUiState,
    onRetryLimits: () -> Unit,
    onMobileChange: (String) -> Unit,
    onAmountChange: (String) -> Unit,
    onQuickAmountSelect: (Long) -> Unit,
    onResumePending: () -> Unit,
    onDismissPendingBanner: () -> Unit,
) {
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
                    title = "Unfinished UPI collection",
                    message = "You have a previous UPI QR request whose status was not confirmed.",
                    actionLabel = "Resume",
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
                        title = "UPI cash withdrawal unavailable",
                        message = state.limitsError,
                        retryLabel = "Retry",
                        onRetry = onRetryLimits,
                    )
                }
            }
            state.limits != null -> {
                val limits = state.limits
                item { UpiLimitsSummaryCard(limits = limits) }
                item {
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        KitTextField(
                            value = state.customerMobile,
                            onValueChange = onMobileChange,
                            label = "Customer mobile number",
                            placeholder = "10-digit mobile number",
                            helperText = "The customer who pays by UPI",
                            error = state.fieldErrors.mobile,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.testTag("upi-mobile-field"),
                        )
                        KitTextField(
                            value = state.amountInput,
                            onValueChange = onAmountChange,
                            label = "Amount (₹)",
                            placeholder = "e.g. 500",
                            helperText = "Multiples of ${formatRupees(limits.step)}",
                            error = state.fieldErrors.amount,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.testTag("upi-amount-field"),
                        )
                        if (limits.quickAmounts.isNotEmpty()) {
                            val remaining = (limits.dailyMax - limits.dailyUsed).coerceAtLeast(0L)
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                            ) {
                                limits.quickAmounts.forEach { paise ->
                                    val selected = state.amountInput == (paise / 100L).toString()
                                    FilterChip(
                                        selected = selected,
                                        enabled = !state.quoting && paise <= remaining,
                                        onClick = { onQuickAmountSelect(paise) },
                                        label = { Text(formatRupees(paise)) },
                                    )
                                }
                            }
                        }
                        state.quoteError?.let { err ->
                            KitAlertBanner(
                                severity = KitAlertSeverity.Error,
                                title = "Could not fetch quote",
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
private fun UpiLimitsSummaryCard(limits: AppGetUpiLimitsResponse) {
    val remaining = (limits.dailyMax - limits.dailyUsed).coerceAtLeast(0L)
    KitCard(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = "Limits & validity",
            style = KitTheme.type.sectionTitle,
            color = KitTheme.colors.textPrimary,
        )
        KitKeyValueList(
            rows = listOf(
                KitKeyValueRow("Minimum", formatRupees(limits.minAmount)),
                KitKeyValueRow("Maximum", formatRupees(limits.maxAmount)),
                KitKeyValueRow("Daily remaining", formatRupees(remaining)),
                KitKeyValueRow("QR valid for", "${(limits.qrValiditySeconds / 60L).coerceAtLeast(1L)} min"),
            ),
        )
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
    Scaffold(
        topBar = { KitTopAppBar(title = "Review withdrawal", onBack = onBack) },
        bottomBar = {
            if (quote != null) {
                KitStickyBottomBar {
                    KitButton(
                        label = "Generate QR",
                        loading = state.submitting,
                        busyLabel = "Generating QR…",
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
                KitEmptyState(title = "No quote available", description = "Go back and enter customer details.")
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
                    val words = amountInWords(quote.payable)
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
                            KitKeyValueRow("Customer mobile", state.customerMobile),
                            KitKeyValueRow("Cash to give", formatRupees(quote.amount)),
                            KitKeyValueRow("Customer fee", formatRupees(quote.fee)),
                            KitKeyValueRow("Customer pays on QR", formatRupees(quote.payable)),
                            KitKeyValueRow("Commission", formatRupees(quote.commission)),
                            KitKeyValueRow("Wallet credit", formatRupees(quote.walletCredit)),
                        ),
                    )
                }

                KitCard(modifier = Modifier.fillMaxWidth()) {
                    KitCheckbox(
                        checked = state.consent,
                        onCheckedChange = onConsentChange,
                        label = "Customer agrees to pay ${formatRupees(quote.payable)} via UPI QR (including ${formatRupees(quote.fee)} fee).",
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
    val context = LocalContext.current
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val upiStrings = rememberUpiStrings()

    var nowMillis by remember { mutableLongStateOf(System.currentTimeMillis()) }
    val expiresMillis = remember(collection?.expiresAt) {
        collection?.expiresAt?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }
    }

    // Countdown ticker & automatic status polling (3s pending, 5s expired up to +60s)
    LaunchedEffect(collection?.id, collection?.status, expiresMillis) {
        if (collection == null) return@LaunchedEffect
        val status = collection.status
        if (status != "pending" && status != "expired") return@LaunchedEffect
        val deadline = (expiresMillis ?: System.currentTimeMillis()) + 60_000L
        while (System.currentTimeMillis() < deadline) {
            nowMillis = System.currentTimeMillis()
            val delayMs = if (status == "pending") 3_000L else 5_000L
            delay(delayMs)
            onRefreshStatus()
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
        topBar = { KitTopAppBar(title = "UPI QR", onBack = onBack) },
        snackbarHost = { KitSnackbarHost(snackbarHostState) },
    ) { padding ->
        if (collection == null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(KitTheme.spacing.lg),
            ) {
                KitEmptyState(title = "No active collection")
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
                            label = UpiValidation.statusLabel(status),
                        )
                    }

                    if (status == "pending") {
                        val clock = "${remainingSec / 60}:${(remainingSec % 60).toString().padStart(2, '0')}"
                        Text(
                            text = if (remainingSec > 0) "Expires in $clock" else "QR validity ended",
                            style = KitTheme.type.bodyMedium,
                            color = if (remainingSec <= 20) KitTheme.colors.warning else KitTheme.colors.textSecondary,
                        )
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
                        Text(
                            text = "UPI pay link / payload",
                            style = KitTheme.type.bodyMedium,
                            color = KitTheme.colors.textPrimary,
                        )
                        Text(
                            text = collection.qrPayload,
                            style = KitTheme.type.small,
                            color = KitTheme.colors.textSecondary,
                            modifier = Modifier.testTag("upi-qr-payload"),
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                        ) {
                            KitButton(
                                label = "Copy link",
                                variant = KitButtonVariant.Secondary,
                                size = KitButtonSize.Sm,
                                enabled = remainingSec > 0L,
                                onClick = {
                                    copyToClipboard(context, "UPI link", collection.qrPayload)
                                    scope.launch { snackbarHostState.showSnackbar("UPI link copied") }
                                },
                                modifier = Modifier.weight(1f).testTag("upi-copy-link"),
                            )
                            KitButton(
                                label = "Share link",
                                variant = KitButtonVariant.Secondary,
                                size = KitButtonSize.Sm,
                                enabled = remainingSec > 0L,
                                leadingIcon = Icons.Filled.Share,
                                onClick = {
                                    val intent = Intent(Intent.ACTION_SEND).apply {
                                        type = "text/plain"
                                        putExtra(
                                            Intent.EXTRA_TEXT,
                                            "Pay ${formatRupees(collection.payable)} via UPI: ${collection.qrPayload}",
                                        )
                                    }
                                    context.startActivity(Intent.createChooser(intent, "Share UPI link"))
                                },
                                modifier = Modifier.weight(1f).testTag("upi-share-link"),
                            )
                        }
                        if (remainingSec == 0L) {
                            KitButton(
                                label = "Generate new QR",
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
                                title = title ?: UpiValidation.statusLabel(status),
                                message = detail ?: "",
                            )
                        }
                    }

                    KitDivider()
                    KitKeyValueList(
                        rows = buildList {
                            if (collection.customerMobile.isNotBlank()) {
                                add(KitKeyValueRow("Customer mobile", collection.customerMobile))
                            }
                            add(KitKeyValueRow(if (collection.isDynamicQr) "Principal" else "Cash to give", formatRupees(collection.amount)))
                            add(KitKeyValueRow("Customer pays", formatRupees(collection.payable)))
                            collection.utr?.let { add(KitKeyValueRow("UPI reference", it)) }
                        },
                    )
                }

                state.pollingError?.let { err ->
                    KitAlertBanner(
                        severity = KitAlertSeverity.Warning,
                        title = "Couldn't get the latest status",
                        message = err,
                    )
                }
                state.cancelError?.let { err ->
                    KitAlertBanner(
                        severity = KitAlertSeverity.Error,
                        title = "Cancel failed",
                        message = err,
                    )
                }

                if (status == "pending") {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                    ) {
                        KitButton(
                            label = "Check status",
                            variant = KitButtonVariant.Secondary,
                            leadingIcon = Icons.Filled.Refresh,
                            loading = state.checkingStatus,
                            busyLabel = "Checking…",
                            onClick = onRefreshStatus,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("upi-check-status"),
                        )
                        KitButton(
                            label = "Cancel QR",
                            variant = KitButtonVariant.Text,
                            loading = state.cancelling,
                            busyLabel = "Cancelling…",
                            onClick = onCancelQr,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("upi-cancel-qr"),
                        )
                    }
                } else {
                    if (status == "success") {
                        KitButton(
                            label = "View receipt",
                            onClick = onViewReceipt,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("upi-view-receipt"),
                        )
                    }
                    KitButton(
                        label = when {
                            status != "success" -> upiStrings.startAgain
                            collection?.isDynamicQr == true -> upiStrings.newCollection
                            else -> upiStrings.newWithdrawal
                        },
                        variant = if (status == "success") KitButtonVariant.Secondary else KitButtonVariant.Primary,
                        onClick = onDone,
                        modifier = Modifier.fillMaxWidth(),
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
                    null to "All",
                    AppListUpiCollectionsResponseItemsItemStatus.PENDING to "Waiting",
                    AppListUpiCollectionsResponseItemsItemStatus.SUCCESS to "Paid",
                    AppListUpiCollectionsResponseItemsItemStatus.FAILED to "Failed",
                    AppListUpiCollectionsResponseItemsItemStatus.EXPIRED to "Expired",
                    AppListUpiCollectionsResponseItemsItemStatus.CANCELLED to "Cancelled",
                )
                filters.forEach { (filterStatus, label) ->
                    FilterChip(
                        selected = state.historyStatusFilter == filterStatus,
                        onClick = { onFilterHistory(filterStatus) },
                        label = { Text(label) },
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
                        title = "Withdrawals unavailable",
                        message = state.historyError,
                        retryLabel = "Retry",
                        onRetry = onRetryHistory,
                    )
                }
            }
            state.historyItems.isEmpty() -> {
                item {
                    KitEmptyState(
                        title = "No withdrawals today",
                        description = "Today's UPI cash withdrawals will appear here.",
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
                                label = UpiValidation.statusLabel(item.status),
                            )
                        }
                        Text(
                            text = if (item.kind == "dynamic_qr") "Dynamic QR" else "Cash withdrawal · ${item.customerMobile}",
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
                                "pending" -> "Open QR"
                                "success" -> "Receipt"
                                else -> "Details"
                            },
                            variant = KitButtonVariant.Secondary,
                            size = KitButtonSize.Sm,
                            onClick = { onOpenHistoryItem(item) },
                        )
                    }
                }
                if (state.historyNextCursor != null) {
                    item {
                        KitButton(
                            label = "Load more",
                            variant = KitButtonVariant.Secondary,
                            loading = state.loadingHistory,
                            onClick = onLoadMoreHistory,
                            modifier = Modifier.fillMaxWidth(),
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
) {
    val context = LocalContext.current
    Scaffold(
        topBar = { KitTopAppBar(title = "UPI receipt", onBack = onBack) },
    ) { padding ->
        if (collection == null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(KitTheme.spacing.lg),
            ) {
                KitEmptyState(title = "No receipt available")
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
            val agentStrings = rememberAgentStrings()
            val model = ReceiptModel(
                title = agentStrings.receiptNeutralTitle,
                status = status,
                amountPaise = collection.amount,
                rows = buildList {
                    add(ReceiptRow("service", "Service", "UPI cash withdrawal"))
                    add(ReceiptRow("customerMobile", "Customer mobile", collection.customerMobile))
                    add(ReceiptRow("fee", "Customer fee", formatRupees(collection.fee)))
                    add(ReceiptRow("payable", "Paid by customer", formatRupees(collection.payable)))
                    add(
                        ReceiptRow(
                            "commission",
                            "Commission",
                            formatRupees(collection.commission),
                            audience = ReceiptAudience.Agent,
                        ),
                    )
                    add(
                        ReceiptRow(
                            "walletCredit",
                            "Wallet credit",
                            formatRupees(collection.walletCredit ?: 0L),
                            audience = ReceiptAudience.Agent,
                        ),
                    )
                    collection.utr?.let { add(ReceiptRow("utr", "UPI reference", it)) }
                },
                reference = collection.id,
                occurredAtMillis = occurredMillis,
                message = collection.message ?: collection.reasonMessage,
            )
            ReceiptScreen(
                receipt = model,
                strings = agentStrings,
                statusLabel = UpiValidation.statusLabel(collection.status),
                onShare = {
                    shareReceipt(
                        context,
                        createReceiptImageUri(context, model, strings = agentStrings),
                        chooserTitle = agentStrings.shareReceiptChooser,
                    )
                },
                onDone = onDone,
                modifier = Modifier.padding(padding),
            )
        }
    }
}

private fun copyToClipboard(context: Context, label: String, value: String) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    clipboard.setPrimaryClip(ClipData.newPlainText(label, value))
}
