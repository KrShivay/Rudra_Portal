package com.application.rdagent.settlement

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Send
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.components.KitImagePreview
import dev.rd.kit.ui.components.KitModalDialog
import java.io.ByteArrayOutputStream
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetTransactionResponse
import com.application.rdagent.common.api.generated.AppGetTransactionResponseSettlementReceiptMode
import com.application.rdagent.common.api.generated.AppGetTransactionResponseState
import com.application.rdagent.common.api.generated.AppListSettlementAccountsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListSettlementAccountsResponseLimits
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItemState
import com.application.rdagent.common.ui.AgentAmountField
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.AgentMessageSet
import com.application.rdagent.common.ui.AgentStrings
import com.application.rdagent.common.ui.rememberAgentStrings
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReceiptRow
import com.application.rdagent.common.ui.ReceiptScreen
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.rememberAgentStrings
import com.application.rdagent.common.ui.rememberAmountInWords
import com.application.rdagent.common.ui.rememberBalanceRevealState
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
import dev.rd.kit.ui.components.KitListItem
import dev.rd.kit.ui.components.KitRadioGroup
import dev.rd.kit.ui.components.KitSearchSelect
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitStepperHeader
import dev.rd.kit.ui.components.KitStickyBottomBar
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.formatIstDateTime
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun SettlementHomeScreen(
    state: SettlementUiState,
    wallet: WalletBalance?,
    agentCode: String?,
    onBack: () -> Unit,
    onSelectTab: (SettlementTab) -> Unit,
    onRetryAccounts: () -> Unit,
    onRefreshToday: () -> Unit,
    onSelectAccount: (AppListSettlementAccountsResponseItemsItem) -> Unit,
    onAmountChange: (String) -> Unit,
    onApplyAvailable: () -> Unit,
    onSelectMode: (SettlementMode) -> Unit,
    onReviewPayout: () -> Unit,
    onOpenAddAccount: () -> Unit,
    onDeleteAccount: (String) -> Unit = {},
    onConfirmDeleteAccount: (String) -> Unit = {},
    onCancelDeleteAccount: () -> Unit = {},
    onOpenTransaction: (String) -> Unit,
    onResumePending: () -> Unit,
    onDismissOutcome: () -> Unit,
    sessionLocked: Boolean = false,
) {
    val strings = rememberSettlementStrings()
    val agentStrings = rememberAgentStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val colors = KitTheme.colors
    var showDeleted by remember { mutableStateOf(false) }
    val balanceRevealState = rememberBalanceRevealState(sessionLocked = sessionLocked)
    var confirmRevealAndFill by remember { mutableStateOf(false) }

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.title,
                onBack = onBack,
            )
        },
        bottomBar = {
            if (state.tab == SettlementTab.PAYOUT &&
                state.accountsData != null &&
                state.activeAccounts.isNotEmpty()
            ) {
                KitStickyBottomBar {
                    KitButton(
                        label = strings.reviewPayoutButton,
                        onClick = onReviewPayout,
                        loading = state.quotingPayout,
                        busyLabel = strings.gettingQuote,
                        enabled = !state.submitting,
                        size = KitButtonSize.Lg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("settlement-review-payout"),
                    )
                }
            }
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("settlement-home-list"),
            contentPadding = PaddingValues(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            if (state.availablePendingRecord != null) {
                item {
                    KitAlertBanner(
                        severity = KitAlertSeverity.Warning,
                        title = strings.pendingSettlementFoundTitle,
                        message = strings.pendingBannerMessage,
                        actionLabel = strings.checkStatusButton,
                        onAction = onResumePending,
                    )
                }
            }

            if (wallet != null) {
                item {
                    MaskedBalance(
                        amountPaise = wallet.availablePaise,
                        onRefresh = {},
                        sessionLocked = sessionLocked,
                        label = strings.availableBalanceLabel,
                        textStyle = KitTheme.type.small,
                        revealState = balanceRevealState,
                    )
                }
            }

            item {
                KitSegmentedTabs(
                    tabs = SettlementTab.entries,
                    selected = state.tab,
                    onSelect = onSelectTab,
                    tabLabel = { it.label(strings) },
                    tabTestTag = { "settlement-tab-${it.name.lowercase()}" },
                    modifier = Modifier.testTag("settlement-tabs"),
                )
            }

            when (state.tab) {
                SettlementTab.PAYOUT -> {
                    if (state.loadingAccounts && state.accountsData == null) {
                        item { KitSkeletonCard() }
                        item { KitSkeletonCard() }
                    } else if (state.accountsError != null && state.accountsData == null) {
                        item {
                            KitErrorState(
                                title = strings.accountsUnavailableTitle,
                                message = state.accountsError,
                                retryLabel = strings.retryButton,
                                onRetry = onRetryAccounts,
                            )
                        }
                    } else if (state.accountsData != null) {
                        val limits = state.accountsData.limits
                        item {
                            LimitsSummaryCard(limits = limits)
                        }
                        if (state.activeAccounts.isEmpty()) {
                            item {
                                KitEmptyState(
                                    title = strings.noBankAccountsTitle,
                                    description = strings.noBankAccountsDesc,
                                    actionLabel = strings.addAccountButton,
                                    onAction = onOpenAddAccount,
                                )
                            }
                        } else {
                            item {
                                PayoutFormCard(
                                    state = state,
                                    wallet = wallet,
                                    limits = limits,
                                    balanceRevealed = balanceRevealState.value,
                                    onSelectAccount = onSelectAccount,
                                    onAmountChange = onAmountChange,
                                    onApplyAvailable = {
                                        if (balanceRevealState.value) {
                                            onApplyAvailable()
                                        } else {
                                            confirmRevealAndFill = true
                                        }
                                    },
                                    onSelectMode = onSelectMode,
                                )
                            }
                        }
                    }
                }

                SettlementTab.ACCOUNTS -> {
                    if (state.loadingAccounts && state.accountsData == null) {
                        item { KitSkeletonCard() }
                        item { KitSkeletonCard() }
                    } else if (state.accountsError != null && state.accountsData == null) {
                        item {
                            KitErrorState(
                                title = strings.accountsUnavailableTitle,
                                message = state.accountsError,
                                retryLabel = strings.retryButton,
                                onRetry = onRetryAccounts,
                            )
                        }
                    } else if (state.accountsData != null) {
                        item {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "${strings.activeAccountsHeader} (${state.activeAccounts.size})",
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                )
                                KitButton(
                                    label = strings.addAccountButton,
                                    onClick = onOpenAddAccount,
                                    enabled = !state.atAccountLimit,
                                    leadingIcon = Icons.Filled.Add,
                                    size = KitButtonSize.Sm,
                                    modifier = Modifier.testTag("settlement-add-account-btn"),
                                )
                            }
                        }

                        if (state.atAccountLimit) {
                            item {
                                Text(
                                    text = strings.accountLimitMessage(
                                        SettlementValidation.maxAccounts(state.accountsData.limits),
                                    ),
                                    style = KitTheme.type.small,
                                    color = colors.textSecondary,
                                )
                            }
                        }

                        if (state.pendingAccounts.isNotEmpty()) {
                            item {
                                Text(
                                    text = "${strings.pendingAccountsHeader} (${state.pendingAccounts.size})",
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                )
                            }
                            items(state.pendingAccounts, key = { it.id }) { account ->
                                StatusAccountRowCard(
                                    account = account,
                                    status = KitStatus.Pending,
                                    statusLabel = strings.pendingStatus,
                                )
                            }
                        }

                        if (state.activeAccounts.isEmpty() && state.pendingAccounts.isEmpty()) {
                            item {
                                KitEmptyState(
                                    title = strings.noActiveAccountsTitle,
                                    description = strings.noActiveAccountsDesc,
                                    actionLabel = strings.addAccountButton,
                                    onAction = onOpenAddAccount,
                                )
                            }
                        } else {
                            items(state.activeAccounts, key = { it.id }) { account ->
                                AccountRowCard(account = account, onDelete = { onDeleteAccount(account.id) })
                            }
                        }

                        if (state.deniedAccounts.isNotEmpty()) {
                            item {
                                Text(
                                    text = "${strings.deniedAccountsHeader} (${state.deniedAccounts.size})",
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                )
                            }
                            items(state.deniedAccounts, key = { it.id }) { account ->
                                StatusAccountRowCard(
                                    account = account,
                                    status = KitStatus.Failed,
                                    statusLabel = strings.deniedStatus,
                                )
                            }
                        }

                        item {
                            KitCard {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = "${strings.deletedAccountsHeader} (${state.deletedAccounts.size})",
                                        style = KitTheme.type.bodyMedium,
                                        color = colors.textPrimary,
                                    )
                                    KitButton(
                                        label = if (showDeleted) strings.hideButton else strings.showButton,
                                        onClick = { showDeleted = !showDeleted },
                                        variant = KitButtonVariant.Text,
                                        leadingIcon = if (showDeleted) {
                                            Icons.Filled.KeyboardArrowUp
                                        } else {
                                            Icons.Filled.KeyboardArrowDown
                                        },
                                        size = KitButtonSize.Sm,
                                    )
                                }
                                if (showDeleted) {
                                    KitDivider()
                                    if (state.deletedAccounts.isEmpty()) {
                                        Text(
                                            text = strings.noDeletedAccounts,
                                            style = KitTheme.type.small,
                                            color = colors.textSecondary,
                                        )
                                    } else {
                                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                            state.deletedAccounts.forEach { acc ->
                                                Text(
                                                    text = "${acc.holderName} · ${acc.bankName} · ${acc.ifsc} · ${acc.accountNumber}",
                                                    style = KitTheme.type.small,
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

                SettlementTab.TODAY -> {
                    item {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = strings.todaysPayoutsTitle,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                            )
                            KitButton(
                                label = strings.refreshButton,
                                onClick = onRefreshToday,
                                variant = KitButtonVariant.Outline,
                                leadingIcon = Icons.Filled.Refresh,
                                size = KitButtonSize.Sm,
                            )
                        }
                    }

                    if (state.loadingToday && state.todayItems.isEmpty()) {
                        item { KitSkeletonCard() }
                        item { KitSkeletonCard() }
                    } else if (state.todayError != null) {
                        item {
                            KitErrorState(
                                title = strings.todaysPayoutsUnavailableTitle,
                                message = state.todayError,
                                retryLabel = strings.retryButton,
                                onRetry = onRefreshToday,
                            )
                        }
                    } else if (state.todayItems.isEmpty()) {
                        item {
                            KitEmptyState(
                                title = strings.noPayoutsTodayTitle,
                                description = strings.noPayoutsTodayDesc,
                            )
                        }
                    } else {
                        items(state.todayItems, key = { it.id }) { txn ->
                            val status = when (txn.state) {
                                AppListTransactionsResponseItemsItemState.SUCCESS -> KitStatus.Success
                                AppListTransactionsResponseItemsItemState.PENDING -> KitStatus.Pending
                                AppListTransactionsResponseItemsItemState.FAILED -> KitStatus.Failed
                                AppListTransactionsResponseItemsItemState.REVERSED -> KitStatus.Reversed
                            }
                            val ms = SettlementValidation.parseIsoMillis(txn.createdAt)
                            KitListItem(
                                title = formatRupees(txn.amount),
                                subtitle = buildString {
                                    append(ms?.let { formatIstDateTime(it) } ?: txn.createdAt)
                                    txn.partnerRef?.let { append(" · ${strings.receiptReference}: $it") }
                                },
                                trailing = {
                                    KitStatusPill(
                                        status = status,
                                        label = when (status) {
                                            KitStatus.Success -> agentStrings.statusSuccess
                                            KitStatus.Pending -> agentStrings.statusPending
                                            KitStatus.Reversed -> strings.reversedStatus
                                            else -> agentStrings.statusFailed
                                        },
                                    )
                                },
                                onClick = { onOpenTransaction(txn.id) },
                            )
                        }
                    }
                }
            }
        }
    }

    val deleteAccount = state.activeAccounts.firstOrNull { it.id == state.deleteConfirmationAccountId }
    if (deleteAccount != null) {
        KitModalDialog(
            title = strings.deleteAccountDialogTitle,
            onDismissRequest = onCancelDeleteAccount,
            confirmLabel = strings.continueToTpinButton,
            onConfirm = { onConfirmDeleteAccount(deleteAccount.id) },
            dismissLabel = strings.cancelButton,
            onDismiss = onCancelDeleteAccount,
            modifier = Modifier.testTag("settlement-delete-dialog"),
        ) {
            KitKeyValueList(
                rows = listOf(
                    KitKeyValueRow(strings.receiptAccountHolder, deleteAccount.holderName),
                    KitKeyValueRow(strings.receiptBank, "${deleteAccount.bankName} · ${deleteAccount.ifsc}"),
                    KitKeyValueRow(strings.receiptAccountNumber, "•••• ${deleteAccount.accountNumber.takeLast(4)}"),
                ),
            )
        }
    }

    if (confirmRevealAndFill) {
        KitModalDialog(
            title = strings.revealAndFillTitle,
            onDismissRequest = { confirmRevealAndFill = false },
            confirmLabel = strings.revealAndFillConfirm,
            onConfirm = {
                confirmRevealAndFill = false
                balanceRevealState.value = true
                onApplyAvailable()
            },
            dismissLabel = strings.cancelButton,
            onDismiss = { confirmRevealAndFill = false },
            modifier = Modifier.testTag("settlement-reveal-fill-dialog"),
        ) {
            Text(
                text = strings.revealAndFillMessage,
                style = KitTheme.type.body,
                color = colors.textSecondary,
            )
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
private fun LimitsSummaryCard(limits: AppListSettlementAccountsResponseLimits) {
    val strings = rememberSettlementStrings()
    val dailyRemaining = (limits.dailyMaxPaise - limits.dailyUsedPaise).coerceAtLeast(0L)
    KitCard {
        Text(
            text = strings.settlementLimitsTitle,
            style = KitTheme.type.sectionTitle,
            color = KitTheme.colors.textPrimary,
        )
        KitKeyValueList(
            rows = listOf(
                KitKeyValueRow(strings.minimumPayoutLabel, formatRupees(limits.minPaise)),
                KitKeyValueRow(strings.impsMaximumLabel, formatRupees(limits.impsMaxPaise)),
                KitKeyValueRow(strings.neftMaximumLabel, formatRupees(limits.neftMaxPaise)),
                KitKeyValueRow(strings.dailyRemainingLabel, formatRupees(dailyRemaining)),
            ),
        )
    }
}

@Composable
private fun PayoutFormCard(
    state: SettlementUiState,
    wallet: WalletBalance?,
    limits: AppListSettlementAccountsResponseLimits,
    balanceRevealed: Boolean,
    onSelectAccount: (AppListSettlementAccountsResponseItemsItem) -> Unit,
    onAmountChange: (String) -> Unit,
    onApplyAvailable: () -> Unit,
    onSelectMode: (SettlementMode) -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberSettlementStrings()
    val modeMax = if (state.mode == SettlementMode.IMPS) limits.impsMaxPaise else limits.neftMaxPaise
    val available = state.availableToSettlePaise(wallet?.availablePaise)

    KitCard {
        KitSearchSelect(
            label = strings.settlementAccountLabel,
            options = state.activeAccounts,
            selected = state.selectedAccount,
            onSelect = onSelectAccount,
            optionLabel = { acc ->
                val cooldown = if (SettlementValidation.isCoolingDown(acc)) {
                    " (${SettlementValidation.availableFromLabel(acc.payoutAllowedAt, strings)})"
                } else {
                    ""
                }
                "${acc.holderName} · ${acc.bankName} · ${acc.accountNumber}$cooldown"
            },
            placeholder = strings.selectBankAccountPlaceholder,
            searchPlaceholder = strings.searchAccountPlaceholder,
            modifier = Modifier.testTag("settlement-account-picker"),
        )

        if (state.activeAccounts.any { SettlementValidation.isCoolingDown(it) } && limits.payoutWaitHours > 0L) {
            Text(
                text = strings.coolingDownHint(limits.payoutWaitHours),
                style = KitTheme.type.caption,
                color = colors.textSecondary,
            )
        }

        state.selectedAccount?.let { acc ->
            Text(
                text = "${acc.bankName} · ${acc.ifsc} · ${acc.accountNumber}",
                style = KitTheme.type.caption,
                color = colors.textSecondary,
            )
        }

        val limitText = strings.payoutLimitHint(formatRupees(limits.minPaise), state.mode.label, formatRupees(modeMax))
        AgentAmountField(
            value = state.amountInput,
            onValueChange = onAmountChange,
            label = strings.payoutAmountLabel,
            placeholder = strings.payoutAmountPlaceholder,
            helperText = if (available >= limits.minPaise) null else (state.payoutError ?: limitText),
            error = state.payoutError,
            modifier = Modifier.testTag("settlement-amount-input"),
        )

        if (available >= limits.minPaise) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = limitText,
                    style = KitTheme.type.caption,
                    color = colors.textSecondary,
                    modifier = Modifier.weight(1f),
                )
                KitButton(
                    label = if (balanceRevealed) {
                        strings.useAvailable(formatRupees(available))
                    } else {
                        strings.useAvailableHidden
                    },
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                    onClick = onApplyAvailable,
                    modifier = Modifier.testTag("settlement-use-available"),
                )
            }
        }

        Text(
            text = strings.transferModeLabel,
            style = KitTheme.type.small,
            fontWeight = FontWeight.Medium,
            color = colors.textPrimary,
        )

        KitRadioGroup(
            options = SettlementMode.entries,
            selected = state.mode,
            onSelect = onSelectMode,
            optionLabel = { it.label },
            modifier = Modifier.testTag("settlement-mode-group"),
        )
    }
}

@Composable
private fun StatusAccountRowCard(
    account: AppListSettlementAccountsResponseItemsItem,
    status: KitStatus,
    statusLabel: String,
) {
    val strings = rememberSettlementStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    KitCard {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xxs),
            ) {
                Text(
                    text = account.holderName,
                    style = KitTheme.type.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = KitTheme.colors.textPrimary,
                )
                Text(
                    text = "${account.bankName} · ${account.ifsc}",
                    style = KitTheme.type.small,
                    color = KitTheme.colors.textSecondary,
                )
                Text(
                    text = account.accountNumber,
                    style = KitTheme.type.small,
                    color = KitTheme.colors.textPrimary,
                )
                account.remarks?.takeIf { it.isNotBlank() }?.let { remarks ->
                    Text(
                        text = remarks,
                        style = KitTheme.type.caption,
                        color = if (status == KitStatus.Failed) KitTheme.colors.error else KitTheme.colors.textSecondary,
                    )
                }
            }
            KitStatusPill(
                status = status,
                label = statusLabel,
            )
        }
    }
}

@Composable
private fun AccountRowCard(account: AppListSettlementAccountsResponseItemsItem, onDelete: () -> Unit) {
    val strings = rememberSettlementStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val cooling = SettlementValidation.isCoolingDown(account)
    KitCard {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xxs),
            ) {
                Text(
                    text = account.holderName,
                    style = KitTheme.type.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = KitTheme.colors.textPrimary,
                )
                Text(
                    text = "${account.bankName} · ${account.ifsc}",
                    style = KitTheme.type.small,
                    color = KitTheme.colors.textSecondary,
                )
                Text(
                    text = account.accountNumber,
                    style = KitTheme.type.small,
                    color = KitTheme.colors.textPrimary,
                )
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                KitStatusPill(
                    status = if (cooling) KitStatus.Pending else KitStatus.Success,
                    label = if (cooling) SettlementValidation.availableFromLabel(account.payoutAllowedAt, strings) else strings.activeStatus,
                )
                KitButton(
                    label = strings.deleteButton,
                    onClick = onDelete,
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                )
            }
        }
    }
}

@Composable
fun SettlementPayoutConfirmScreen(
    state: SettlementUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onRefreshQuote: () -> Unit,
    onAuthorizePayout: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val strings = rememberSettlementStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val colors = KitTheme.colors
    val quote = state.payoutQuote
    val account = state.selectedAccount

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.reviewPayoutTitle,
                onBack = onBack,
            )
        },
        bottomBar = {
            if (quote != null) {
                KitStickyBottomBar {
                    if (state.quoteExpired) {
                        KitButton(
                            label = strings.getNewQuoteButton,
                            onClick = onRefreshQuote,
                            loading = state.quotingPayout,
                            busyLabel = strings.refreshingQuote,
                            leadingIcon = Icons.Filled.Refresh,
                            size = KitButtonSize.Lg,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("settlement-refresh-quote"),
                        )
                    } else {
                        KitButton(
                            label = strings.continueToTpinButton,
                            onClick = onAuthorizePayout,
                            loading = state.submitting,
                            busyLabel = strings.submittingLabel,
                            leadingIcon = Icons.Filled.Send,
                            size = KitButtonSize.Lg,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("settlement-authorize-payout"),
                        )
                    }
                }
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
            if (quote == null || account == null) {
                KitEmptyState(
                    title = strings.quoteUnavailableTitle,
                    description = strings.quoteUnavailableDesc,
                    actionLabel = strings.backButton,
                    onAction = onBack,
                )
            } else {
                KitCard {
                    Text(
                        text = formatRupees(quote.total),
                        style = KitTheme.type.pageTitle,
                        color = colors.textPrimary,
                        modifier = Modifier.testTag("settlement-quote-total"),
                    )
                    Text(
                        text = rememberAmountInWords(quote.total),
                        style = KitTheme.type.small,
                        color = colors.textSecondary,
                    )
                }

                KitCard {
                    KitKeyValueList(
                        rows = listOf(
                            KitKeyValueRow(strings.receiptAccountHolder, account.holderName),
                            KitKeyValueRow(strings.receiptBank, "${account.bankName} · ${account.ifsc}"),
                            KitKeyValueRow(strings.receiptAccountNumber, account.accountNumber),
                            KitKeyValueRow(strings.receiptMode, state.mode.label),
                            KitKeyValueRow(strings.receiptBankReceives, formatRupees(quote.amount)),
                            KitKeyValueRow(strings.receiptFee, formatRupees(quote.fee)),
                            KitKeyValueRow(strings.receiptGst, formatRupees(quote.gst)),
                            KitKeyValueRow(strings.totalWalletDebit, formatRupees(quote.total)),
                        ),
                    )
                }

                Text(
                    text = SettlementValidation.formatCountdown(state.quoteRemainingSeconds, lang),
                    style = KitTheme.type.small,
                    color = if (state.quoteExpired) colors.error else colors.textSecondary,
                    modifier = Modifier.testTag("settlement-quote-countdown"),
                )

                Text(
                    text = strings.payoutTpinHint,
                    style = KitTheme.type.caption,
                    color = colors.textSecondary,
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

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AddAccountScreen(
    state: SettlementUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onSelectAddMode: (AddAccountMode) -> Unit = {},
    onBankNameChange: (String) -> Unit = {},
    onIfscChange: (String) -> Unit,
    onRetryIfsc: () -> Unit,
    onOpenDirectory: () -> Unit = {},
    onCloseDirectory: () -> Unit = {},
    onSelectDirectoryBank: (com.application.rdagent.common.api.generated.AppListSettlementBanksResponseItemsItem) -> Unit = {},
    onSelectDirectoryState: (com.application.rdagent.common.api.generated.AppListSettlementBankStatesResponseItemsItem) -> Unit = {},
    onSelectDirectoryDistrict: (com.application.rdagent.common.api.generated.AppListSettlementBankDistrictsResponseItemsItem) -> Unit = {},
    onSelectDirectoryBranch: (com.application.rdagent.common.api.generated.AppListSettlementBankBranchesResponseItemsItem) -> Unit = {},
    onAccountNumberChange: (String) -> Unit,
    onConfirmAccountNumberChange: (String) -> Unit,
    onHolderNameChange: (String) -> Unit = {},
    onManualSlipPicked: (ByteArray, String, String) -> Unit = { _, _, _ -> },
    onClearManualSlip: () -> Unit = {},
    onNextToVerifyQuote: () -> Unit,
    onBackToDetails: () -> Unit,
    onVerifyAccount: () -> Unit,
    onConfirmAdd: () -> Unit,
    onSendOtp: () -> Unit = {},
    onOtpCodeChange: (String) -> Unit = {},
    onVerifyOtp: () -> Unit = {},
    onSubmitManual: () -> Unit = {},
    onDismissOutcome: () -> Unit,
) {
    val strings = rememberSettlementStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val colors = KitTheme.colors
    val context = LocalContext.current
    val scrollState = rememberScrollState()
    val steps = listOf(strings.stepAccountDetails, strings.stepReviewVerification, strings.stepConfirmAccount)

    val cameraLauncher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicturePreview()) { bitmap ->
        if (bitmap != null) {
            val out = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.JPEG, 85, out)
            onManualSlipPicked(out.toByteArray(), "image/jpeg", "cancelled-cheque.jpg")
        }
    }
    val galleryLauncher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) {
            readSettlementSlipUri(context, uri)?.let { (bytes, type, name) ->
                onManualSlipPicked(bytes, type, name)
            }
        }
    }
    val fileLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            readSettlementSlipUri(context, uri)?.let { (bytes, type, name) ->
                onManualSlipPicked(bytes, type, name)
            }
        }
    }

    val formFocus = rememberKitFormFocusState("bankName", "ifsc", "accountNumber", "confirmAccountNumber", "holderName", "slip", "otpCode")
    val errorMap = remember(state.addFieldErrors) {
        mapOf(
            "bankName" to state.addFieldErrors.bankName,
            "ifsc" to state.addFieldErrors.ifsc,
            "accountNumber" to state.addFieldErrors.accountNumber,
            "confirmAccountNumber" to state.addFieldErrors.confirmAccountNumber,
            "holderName" to state.addFieldErrors.holderName,
            "slip" to state.addFieldErrors.slip,
            "otpCode" to state.addFieldErrors.otpCode,
        )
    }
    KitScrollToFirstErrorEffect(errors = errorMap, formState = formFocus)

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.addAccountTitle,
                onBack = onBack,
            )
        },
        bottomBar = {
            KitStickyBottomBar {
                if (state.addMode == AddAccountMode.MANUAL) {
                    KitButton(
                        label = strings.submitManualButton,
                        onClick = onSubmitManual,
                        loading = state.addingAccount || state.submitting,
                        busyLabel = strings.submitManualBusy,
                        size = KitButtonSize.Lg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("add-account-submit-manual"),
                    )
                } else {
                    when (state.addStep) {
                        0 -> KitButton(
                            label = strings.nextButton,
                            onClick = onNextToVerifyQuote,
                            loading = state.quotingVerify,
                            busyLabel = strings.gettingQuote,
                            size = KitButtonSize.Lg,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("add-account-next"),
                        )
                        1 -> Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                        ) {
                            KitButton(
                                label = strings.backButton,
                                onClick = onBackToDetails,
                                variant = KitButtonVariant.Outline,
                                enabled = !state.submitting,
                                modifier = Modifier.weight(1f),
                            )
                            KitButton(
                                label = strings.continueToTpinButton,
                                onClick = onVerifyAccount,
                                loading = state.submitting || state.quotingVerify,
                                busyLabel = strings.verifyingLabel,
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("add-account-verify"),
                            )
                        }
                        else -> when {
                            state.verificationInvalid -> KitButton(
                                label = strings.verifyAgainButton,
                                onClick = onBackToDetails,
                                variant = KitButtonVariant.Outline,
                                size = KitButtonSize.Lg,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            state.otpPrompt != null && !state.otpPrompt.otpSent -> KitButton(
                                label = strings.sendOtpButton,
                                onClick = onSendOtp,
                                loading = state.addingAccount,
                                busyLabel = strings.sendingOtpLabel,
                                size = KitButtonSize.Lg,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("add-account-send-otp"),
                            )
                            state.otpPrompt != null && state.otpPrompt.otpSent -> KitButton(
                                label = strings.verifyOtpButton,
                                onClick = onVerifyOtp,
                                loading = state.addingAccount,
                                busyLabel = strings.verifyingLabel,
                                size = KitButtonSize.Lg,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("add-account-verify-otp"),
                            )
                            else -> KitButton(
                                label = strings.confirmAndAddButton,
                                onClick = onConfirmAdd,
                                loading = state.addingAccount,
                                busyLabel = strings.addingAccountLabel,
                                size = KitButtonSize.Lg,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("add-account-confirm"),
                            )
                        }
                    }
                }
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(scrollState)
                .padding(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            if (state.addStep == 0 && state.otpPrompt == null) {
                KitSegmentedTabs(
                    tabs = AddAccountMode.entries,
                    selected = state.addMode,
                    onSelect = onSelectAddMode,
                    tabLabel = { it.label(strings) },
                    tabTestTag = { "add-account-mode-${it.name.lowercase()}" },
                    modifier = Modifier.testTag("add-account-mode-tabs"),
                )
            }

            if (state.addMode == AddAccountMode.MANUAL) {
                KitCard {
                    KitTextField(
                        value = state.bankNameInput,
                        onValueChange = onBankNameChange,
                        label = strings.bankNameLabel,
                        placeholder = strings.bankNamePlaceholder,
                        error = state.addFieldErrors.bankName,
                        maxLength = 80,
                        modifier = Modifier.kitFormField(formFocus, "bankName").testTag("add-account-bank-name"),
                    )

                    IfscWithDirectoryField(
                        state = state,
                        onIfscChange = onIfscChange,
                        onRetryIfsc = onRetryIfsc,
                        onOpenDirectory = onOpenDirectory,
                    )

                    KitTextField(
                        value = state.accountNumberInput,
                        onValueChange = onAccountNumberChange,
                        label = strings.accountNumberLabel,
                        placeholder = strings.accountNumberPlaceholder,
                        error = state.addFieldErrors.accountNumber,
                        maxLength = 25,
                        keyboardOptions = KeyboardOptions(
                            capitalization = KeyboardCapitalization.Characters,
                            keyboardType = KeyboardType.Ascii,
                        ),
                        modifier = Modifier.kitFormField(formFocus, "accountNumber").testTag("add-account-number"),
                    )

                    KitTextField(
                        value = state.confirmAccountNumberInput,
                        onValueChange = onConfirmAccountNumberChange,
                        label = strings.confirmAccountNumberLabel,
                        placeholder = strings.confirmAccountNumberPlaceholder,
                        error = state.addFieldErrors.confirmAccountNumber,
                        maxLength = 25,
                        keyboardOptions = KeyboardOptions(
                            capitalization = KeyboardCapitalization.Characters,
                            keyboardType = KeyboardType.Ascii,
                        ),
                        modifier = Modifier.kitFormField(formFocus, "confirmAccountNumber").testTag("add-account-confirm-number"),
                    )

                    KitTextField(
                        value = state.holderNameInput,
                        onValueChange = onHolderNameChange,
                        label = strings.holderNameLabel,
                        placeholder = strings.holderNamePlaceholder,
                        error = state.addFieldErrors.holderName,
                        maxLength = 80,
                        modifier = Modifier.kitFormField(formFocus, "holderName").testTag("add-account-holder-name"),
                    )
                }

                KitCard {
                    Text(
                        text = strings.chequeSectionTitle,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                    )
                    Text(
                        text = strings.chequeHelper,
                        style = KitTheme.type.caption,
                        color = colors.textSecondary,
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                    ) {
                        KitButton(
                            label = strings.pickCamera,
                            onClick = { cameraLauncher.launch(null) },
                            variant = KitButtonVariant.Outline,
                            size = KitButtonSize.Sm,
                        )
                        KitButton(
                            label = strings.pickGallery,
                            onClick = { galleryLauncher.launch("image/*") },
                            variant = KitButtonVariant.Outline,
                            size = KitButtonSize.Sm,
                        )
                        KitButton(
                            label = strings.pickFile,
                            onClick = { fileLauncher.launch(arrayOf("image/png", "image/jpeg", "application/pdf")) },
                            variant = KitButtonVariant.Outline,
                            size = KitButtonSize.Sm,
                        )
                    }
                    state.manualSlip?.let { slip ->
                        val bitmap = remember(slip.bytes, slip.contentType) {
                            if (slip.contentType.startsWith("image/")) {
                                BitmapFactory.decodeByteArray(slip.bytes, 0, slip.bytes.size)?.asImageBitmap()
                            } else {
                                null
                            }
                        }
                        if (bitmap != null) {
                            KitImagePreview(
                                painter = BitmapPainter(bitmap),
                                contentDescription = slip.fileName,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(160.dp),
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "${slip.fileName} (${slip.bytes.size / 1024} KB)",
                                style = KitTheme.type.small,
                                color = colors.textPrimary,
                                modifier = Modifier.weight(1f),
                            )
                            KitButton(
                                label = strings.clearSlip,
                                onClick = onClearManualSlip,
                                variant = KitButtonVariant.Text,
                                size = KitButtonSize.Sm,
                            )
                        }
                    }
                    state.addFieldErrors.slip?.let { err ->
                        Text(
                            text = err,
                            style = KitTheme.type.caption,
                            color = colors.error,
                        )
                    }
                }
            } else {
                val stepNumber = state.addStep.coerceIn(0, 2) + 1
                KitStepperHeader(
                    stageLabel = steps[state.addStep.coerceIn(0, 2)],
                    currentStep = stepNumber,
                    totalSteps = steps.size,
                    stepCountLabel = rememberAgentStrings().stepProgressFormat(stepNumber, steps.size),
                )

                when (state.addStep) {
                    0 -> {
                        KitCard {
                            IfscWithDirectoryField(
                                state = state,
                                onIfscChange = onIfscChange,
                                onRetryIfsc = onRetryIfsc,
                                onOpenDirectory = onOpenDirectory,
                            )

                            KitTextField(
                                value = state.accountNumberInput,
                                onValueChange = onAccountNumberChange,
                                label = strings.accountNumberLabel,
                                placeholder = strings.accountNumberPlaceholder,
                                error = state.addFieldErrors.accountNumber,
                                maxLength = 25,
                                keyboardOptions = KeyboardOptions(
                                    capitalization = KeyboardCapitalization.Characters,
                                    keyboardType = KeyboardType.Ascii,
                                ),
                                modifier = Modifier.kitFormField(formFocus, "accountNumber").testTag("add-account-number"),
                            )

                            KitTextField(
                                value = state.confirmAccountNumberInput,
                                onValueChange = onConfirmAccountNumberChange,
                                label = strings.confirmAccountNumberLabel,
                                placeholder = strings.confirmAccountNumberPlaceholder,
                                error = state.addFieldErrors.confirmAccountNumber,
                                maxLength = 25,
                                keyboardOptions = KeyboardOptions(
                                    capitalization = KeyboardCapitalization.Characters,
                                    keyboardType = KeyboardType.Ascii,
                                ),
                                modifier = Modifier.kitFormField(formFocus, "confirmAccountNumber").testTag("add-account-confirm-number"),
                            )
                        }
                    }

                    1 -> {
                        val quote = state.verifyQuote
                        if (state.verifyFeeUpdated) {
                            KitAlertBanner(
                                severity = KitAlertSeverity.Info,
                                message = strings.verificationFeeUpdated,
                            )
                        }
                        if (quote != null) {
                            KitCard {
                                KitKeyValueList(
                                    rows = listOf(
                                        KitKeyValueRow(strings.receiptBank, state.ifscBank?.bank ?: "—"),
                                        KitKeyValueRow(strings.ifscLabel, state.ifscInput),
                                        KitKeyValueRow(strings.accountNumberLabel, state.accountNumberInput),
                                        KitKeyValueRow(strings.verificationAmountLabel, formatRupees(quote.amount)),
                                        KitKeyValueRow(strings.receiptFee, formatRupees(quote.fee)),
                                        KitKeyValueRow(strings.receiptGst, formatRupees(quote.gst)),
                                        KitKeyValueRow(strings.totalLabel, formatRupees(quote.total)),
                                    ),
                                )
                            }
                        }
                    }

                    else -> {
                        if (state.verificationInvalid) {
                            KitAlertBanner(
                                severity = KitAlertSeverity.Error,
                                message = strings.verificationExpiredMessage,
                            )
                        }
                        KitCard {
                            KitStatusPill(status = KitStatus.Success, label = strings.verifiedStatus)
                            Spacer(modifier = Modifier.height(KitTheme.spacing.xs))
                            KitKeyValueList(
                                rows = listOf(
                                    KitKeyValueRow(strings.nameAtBankLabel, state.verifiedName ?: "—"),
                                    KitKeyValueRow(strings.receiptBank, state.ifscBank?.bank ?: "—"),
                                    KitKeyValueRow(strings.ifscLabel, state.ifscInput),
                                    KitKeyValueRow(strings.accountNumberLabel, state.accountNumberInput),
                                ),
                            )
                        }

                        KitCard {
                            KitTextField(
                                value = state.holderNameInput,
                                onValueChange = onHolderNameChange,
                                label = strings.holderNameLabel,
                                placeholder = strings.holderNamePlaceholder,
                                error = state.addFieldErrors.holderName,
                                maxLength = 80,
                                modifier = Modifier.kitFormField(formFocus, "holderName").testTag("add-account-holder-name"),
                            )
                        }

                        state.otpPrompt?.let { otp ->
                            KitCard {
                                KitStatusPill(
                                    status = KitStatus.Pending,
                                    label = strings.otpMismatchTitle,
                                )
                                Text(
                                    text = otp.message,
                                    style = KitTheme.type.body,
                                    color = colors.textPrimary,
                                )
                                Text(
                                    text = strings.registeredMobile(otp.mobileMasked),
                                    style = KitTheme.type.small,
                                    color = colors.textSecondary,
                                )
                                if (otp.otpSent) {
                                    KitTextField(
                                        value = otp.codeInput,
                                        onValueChange = onOtpCodeChange,
                                        label = strings.otpCodeLabel,
                                        placeholder = strings.otpCodePlaceholder,
                                        error = state.addFieldErrors.otpCode,
                                        maxLength = 6,
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                        modifier = Modifier.testTag("add-account-otp-code"),
                                    )
                                    val agentStrings = rememberAgentStrings()
                                    val timerText = buildList {
                                        add("${strings.otpExpiresInPrefix} ${SettlementValidation.formatTimerMmSs(otp.expiresRemainingSeconds)}")
                                        otp.attemptsLeft?.let { add(agentStrings.attemptsLeftText(it)) }
                                    }.joinToString(" · ")
                                    Text(
                                        text = timerText,
                                        style = KitTheme.type.caption,
                                        color = colors.textSecondary,
                                    )
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        val canResend = otp.resendRemainingSeconds <= 0L && otp.sendsLeft > 0 && !state.addingAccount
                                        Text(
                                            text = if (otp.resendRemainingSeconds > 0L) {
                                                strings.resendIn(otp.resendRemainingSeconds, otp.sendsLeft)
                                            } else {
                                                strings.resendsLeft(otp.sendsLeft)
                                            },
                                            style = KitTheme.type.caption,
                                            color = colors.textSecondary,
                                        )
                                        KitButton(
                                            label = strings.resendOtpButton,
                                            onClick = onSendOtp,
                                            enabled = canResend,
                                            variant = KitButtonVariant.Text,
                                            size = KitButtonSize.Sm,
                                            modifier = Modifier.testTag("add-account-resend-otp"),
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

    if (state.directoryOpen) {
        KitModalDialog(
            title = strings.bankDirectoryTitle,
            onDismissRequest = onCloseDirectory,
            confirmLabel = strings.closeButton,
            onConfirm = onCloseDirectory,
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                state.directoryError?.let { err ->
                    KitAlertBanner(severity = KitAlertSeverity.Error, message = err)
                }
                KitSearchSelect(
                    label = strings.selectBankLabel,
                    options = state.directoryBanks,
                    selected = state.selectedDirectoryBank,
                    onSelect = onSelectDirectoryBank,
                    optionLabel = { it.name },
                    placeholder = if (state.loadingDirectoryBanks) strings.loadingBanks else strings.chooseBank,
                    modifier = Modifier.testTag("directory-bank-select"),
                )
                if (state.selectedDirectoryBank != null) {
                    KitSearchSelect(
                        label = strings.selectStateLabel,
                        options = state.directoryStates,
                        selected = state.selectedDirectoryState,
                        onSelect = onSelectDirectoryState,
                        optionLabel = { it.name },
                        placeholder = if (state.loadingDirectoryStates) strings.loadingStates else strings.chooseState,
                        modifier = Modifier.testTag("directory-state-select"),
                    )
                }
                if (state.selectedDirectoryState != null) {
                    KitSearchSelect(
                        label = strings.selectDistrictLabel,
                        options = state.directoryDistricts,
                        selected = state.selectedDirectoryDistrict,
                        onSelect = onSelectDirectoryDistrict,
                        optionLabel = { it.name },
                        placeholder = if (state.loadingDirectoryDistricts) strings.loadingDistricts else strings.chooseDistrict,
                        modifier = Modifier.testTag("directory-district-select"),
                    )
                }
                if (state.selectedDirectoryDistrict != null) {
                    KitSearchSelect(
                        label = strings.selectBranchLabel,
                        options = state.directoryBranches,
                        selected = null,
                        onSelect = onSelectDirectoryBranch,
                        optionLabel = { "${it.name} (${it.ifsc})" },
                        placeholder = if (state.loadingDirectoryBranches) strings.loadingBranches else strings.chooseBranch,
                        modifier = Modifier.testTag("directory-branch-select"),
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
            support = SupportDetails(
                agentCode = agentCode,
                requestId = dialog.requestId,
            ),
        )
    }
}

@Composable
private fun IfscWithDirectoryField(
    state: SettlementUiState,
    onIfscChange: (String) -> Unit,
    onRetryIfsc: () -> Unit,
    onOpenDirectory: () -> Unit,
) {
    val strings = rememberSettlementStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    KitTextField(
        value = state.ifscInput,
        onValueChange = onIfscChange,
        label = strings.ifscLabel,
        placeholder = strings.ifscPlaceholder,
        helperText = when {
            state.lookingUpIfsc -> strings.lookingUpIfsc
            state.ifscBank != null -> "${state.ifscBank.bank} · ${state.ifscBank.branch}"
            else -> null
        },
        error = state.addFieldErrors.ifsc ?: state.ifscLookupError,
        maxLength = 11,
        keyboardOptions = KeyboardOptions(
            capitalization = KeyboardCapitalization.Characters,
            keyboardType = KeyboardType.Ascii,
        ),
        modifier = Modifier.testTag("add-account-ifsc"),
    )

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
    ) {
        KitButton(
            label = strings.searchBankDirectory,
            onClick = onOpenDirectory,
            variant = KitButtonVariant.Text,
            leadingIcon = Icons.Filled.Search,
            size = KitButtonSize.Sm,
            modifier = Modifier.testTag("add-account-directory-btn"),
        )
        if (state.ifscLookupError != null && SettlementValidation.IFSC_REGEX.matches(state.ifscInput)) {
            KitButton(
                label = strings.retryIfscLookupButton,
                onClick = onRetryIfsc,
                variant = KitButtonVariant.Outline,
                size = KitButtonSize.Sm,
            )
        }
    }
}

private fun readSettlementSlipUri(context: Context, uri: Uri): Triple<ByteArray, String, String>? {
    val resolver = context.contentResolver
    val type = resolver.getType(uri) ?: "application/octet-stream"
    val bytes = resolver.openInputStream(uri)?.use { it.readBytes() } ?: return null
    val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) cursor.getString(0) else null
    } ?: "cancelled-cheque"
    return Triple(bytes, type, name)
}

@Composable
fun SettlementPendingScreen(
    state: SettlementUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onCheckStatus: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val strings = rememberSettlementStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val colors = KitTheme.colors
    val pending = state.pending

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.pendingTitle,
                onBack = onBack,
            )
        },
        bottomBar = {
            KitStickyBottomBar {
                KitButton(
                    label = strings.checkStatusButton,
                    onClick = onCheckStatus,
                    loading = pending?.checking == true,
                    busyLabel = strings.checkingLabel,
                    leadingIcon = Icons.Filled.Refresh,
                    size = KitButtonSize.Lg,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("settlement-check-status"),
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
            KitCard {
                KitStatusPill(status = KitStatus.Pending, label = strings.pendingStatus)
                Spacer(modifier = Modifier.height(KitTheme.spacing.xs))
                Text(
                    text = pending?.message ?: strings.stillPendingMessage,
                    style = KitTheme.type.body,
                    color = colors.textPrimary,
                )
                pending?.transactionId?.let { txnId ->
                    KitKeyValueList(rows = listOf(KitKeyValueRow(strings.transactionIdLabel, txnId)))
                }
            }
            KitAlertBanner(
                severity = KitAlertSeverity.Warning,
                message = strings.doNotRetryMessage,
            )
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
fun SettlementReceiptScreen(
    state: SettlementUiState,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onDone: () -> Unit,
    onRaiseComplaint: ((String) -> Unit)? = null,
) {
    val strings = rememberSettlementStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val context = LocalContext.current
    val txn = state.receiptTxn

    Scaffold(
        containerColor = KitTheme.colors.background,
        topBar = {
            KitTopAppBar(
                title = rememberSettlementStrings().receiptTitle,
                onBack = onBack,
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            when {
                state.loadingReceipt && txn == null -> {
                    Column(
                        modifier = Modifier.padding(KitTheme.spacing.lg),
                        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                    ) {
                        KitSkeletonCard()
                        KitSkeletonCard()
                    }
                }
                state.receiptError != null && txn == null -> {
                    Column(modifier = Modifier.padding(KitTheme.spacing.lg)) {
                        KitErrorState(
                            title = strings.receiptUnavailableTitle,
                            message = state.receiptError,
                            retryLabel = strings.retryButton,
                            onRetry = onRetry,
                        )
                    }
                }
                txn != null -> {
                    val agentStrings = rememberAgentStrings()
                    val receiptModel = remember(txn, strings, agentStrings) { buildSettlementReceiptModel(txn, strings, agentStrings) }
                    ReceiptScreen(
                        receipt = receiptModel,
                        onShare = {
                            val uri = createReceiptImageUri(context, receiptModel)
                            shareReceipt(context, uri)
                        },
                        onDone = onDone,
                        onRaiseComplaint = onRaiseComplaint?.let { cb -> { cb(txn.id) } },
                    )
                }
            }
        }
    }
}

private fun buildSettlementReceiptModel(
    txn: AppGetTransactionResponse,
    strings: SettlementMessageSet = SettlementStrings.en,
    agentStrings: com.application.rdagent.common.ui.AgentMessageSet = AgentStrings.en,
): ReceiptModel {
    val sr = txn.settlementReceipt
    val status = when (txn.state) {
        AppGetTransactionResponseState.SUCCESS -> ReceiptStatus.SUCCESS
        AppGetTransactionResponseState.PENDING -> ReceiptStatus.PENDING
        AppGetTransactionResponseState.FAILED,
        AppGetTransactionResponseState.REVERSED,
        -> ReceiptStatus.FAILED
    }
    val rows = buildList {
        add(ReceiptRow("service", agentStrings.receiptServiceLabel, strings.receiptServiceValue))
        if (sr != null) {
            add(ReceiptRow("holderName", strings.receiptAccountHolder, sr.holderName))
            add(ReceiptRow("bankName", strings.receiptBank, "${sr.bankName} · ${sr.ifsc}"))
            add(ReceiptRow("accountNumber", strings.receiptAccountNumber, sr.accountNumber))
            sr.mode?.let { mode ->
                add(
                    ReceiptRow(
                        "mode",
                        strings.receiptMode,
                        if (mode == AppGetTransactionResponseSettlementReceiptMode.NEFT) "NEFT" else "IMPS",
                    ),
                )
            }
            add(ReceiptRow("payoutAmount", strings.receiptBankReceives, formatRupees(sr.amount)))
            add(ReceiptRow("fee", strings.receiptFee, formatRupees(sr.fee)))
            add(ReceiptRow("gst", strings.receiptGst, formatRupees(sr.gst)))
            sr.utr?.let { add(ReceiptRow("utr", strings.receiptUtr, it)) }
            add(ReceiptRow("bankRef", strings.receiptBankReference, sr.bankRef))
        } else {
            txn.partnerRef?.let { add(ReceiptRow("partnerRef", strings.receiptReference, it)) }
        }
    }
    val occurredMs = SettlementValidation.parseIsoMillis(txn.completedAt ?: txn.createdAt)
        ?: System.currentTimeMillis()
    return ReceiptModel(
        title = agentStrings.receiptNeutralTitle,
        status = status,
        amountPaise = sr?.total ?: txn.amount,
        rows = rows,
        reference = txn.id,
        occurredAtMillis = occurredMs,
        message = txn.message,
    )
}
