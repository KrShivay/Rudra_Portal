package com.application.rdagent.network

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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Send
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardType
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponse
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponseDirection
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponseKind
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponseStatus
import com.application.rdagent.common.api.generated.AppListNetworkMembersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListNetworkTransfersResponseItemsItemDirection
import com.application.rdagent.common.api.generated.AppListNetworkTransfersResponseItemsItemStatus
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.AgentStrings
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReceiptRow
import com.application.rdagent.common.ui.ReceiptScreen
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.amountInWords
import com.application.rdagent.common.ui.createReceiptImageUri
import com.application.rdagent.common.ui.formatRupees
import com.application.rdagent.common.ui.shareReceipt
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitListItem
import dev.rd.kit.ui.components.KitSearchSelect
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitStickyBottomBar
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.formatIstDateTime
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun NetworkHomeScreen(
    state: NetworkUiState,
    wallet: WalletBalance?,
    agentCode: String?,
    onBack: () -> Unit,
    onSelectKind: (NetworkKind) -> Unit,
    onMemberSearchChange: (String) -> Unit,
    onRetryMembers: () -> Unit,
    onSelectMember: (AppListNetworkMembersResponseItemsItem) -> Unit,
    onNextMembersPage: () -> Unit,
    onResetMembersPage: () -> Unit,
    onIdentifierChange: (String) -> Unit,
    onAmountChange: (String) -> Unit,
    onRemarksChange: (String) -> Unit,
    onReviewAndQuote: () -> Unit,
    onSelectDirectionFilter: (NetworkDirectionFilter) -> Unit,
    onRefreshHistory: () -> Unit,
    onPreviousHistoryPage: () -> Unit,
    onNextHistoryPage: () -> Unit,
    onOpenTransfer: (String) -> Unit,
    onResumePending: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = "Network transfers",
                onBack = onBack,
            )
        },
        bottomBar = {
            if (state.canSend) {
                KitStickyBottomBar {
                    KitButton(
                        label = "Review transfer",
                        onClick = onReviewAndQuote,
                        loading = state.quoting,
                        busyLabel = "Getting quote…",
                        enabled = !state.submitting,
                        size = KitButtonSize.Lg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("network-review-transfer"),
                    )
                }
            }
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("network-home-list"),
            contentPadding = PaddingValues(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            if (state.availablePendingRecord != null) {
                item {
                    KitAlertBanner(
                        severity = KitAlertSeverity.Warning,
                        title = "Pending transfer found",
                        message = "A previous network transfer may still be processing. Check status before starting a new transfer.",
                        actionLabel = "Check status",
                        onAction = onResumePending,
                    )
                }
            }

            if (wallet != null) {
                item {
                    MaskedBalance(
                        amountPaise = wallet.availablePaise,
                        onRefresh = {},
                        label = "Available balance:",
                        textStyle = KitTheme.type.small,
                    )
                }
            }

            item {
                KitSegmentedTabs(
                    tabs = NetworkKind.entries,
                    selected = state.kind,
                    onSelect = onSelectKind,
                    tabLabel = { it.label },
                    modifier = Modifier.testTag("network-kind-tabs"),
                )
            }

            if (state.loadingProfile && !state.profileLoaded) {
                item { KitSkeletonCard() }
            } else if (!state.canSend) {
                item {
                    KitAlertBanner(
                        severity = KitAlertSeverity.Info,
                        message = "See wallet credits received from your network.",
                    )
                }
            } else {
                item {
                    SendTransferFormCard(
                        state = state,
                        onMemberSearchChange = onMemberSearchChange,
                        onRetryMembers = onRetryMembers,
                        onSelectMember = onSelectMember,
                        onNextMembersPage = onNextMembersPage,
                        onResetMembersPage = onResetMembersPage,
                        onIdentifierChange = onIdentifierChange,
                        onAmountChange = onAmountChange,
                        onRemarksChange = onRemarksChange,
                    )
                }
            }

            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = if (state.canSend) "Transfer history" else "Received credits",
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                    )
                    KitButton(
                        label = "Refresh",
                        onClick = onRefreshHistory,
                        variant = KitButtonVariant.Outline,
                        leadingIcon = Icons.Filled.Refresh,
                        size = KitButtonSize.Sm,
                    )
                }
            }

            if (state.canSend) {
                item {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                    ) {
                        NetworkDirectionFilter.entries.forEach { filter ->
                            FilterChip(
                                selected = state.directionFilter == filter,
                                onClick = { onSelectDirectionFilter(filter) },
                                label = { Text(filter.label) },
                            )
                        }
                    }
                }
            }

            if (state.loadingHistory && state.historyItems.isEmpty()) {
                item { KitSkeletonCard() }
                item { KitSkeletonCard() }
            } else if (state.historyError != null) {
                item {
                    KitErrorState(
                        title = "Transfer history unavailable",
                        message = state.historyError,
                        retryLabel = "Retry",
                        onRetry = onRefreshHistory,
                    )
                }
            } else if (state.historyItems.isEmpty()) {
                item {
                    KitEmptyState(
                        title = "No transfers today",
                        description = "Transfers from today appear here.",
                    )
                }
            } else {
                items(state.historyItems, key = { it.id }) { transfer ->
                    val status = when (transfer.status) {
                        AppListNetworkTransfersResponseItemsItemStatus.SUCCESS -> KitStatus.Success
                        AppListNetworkTransfersResponseItemsItemStatus.PENDING -> KitStatus.Pending
                        AppListNetworkTransfersResponseItemsItemStatus.FAILED -> KitStatus.Failed
                    }
                    val sign = if (transfer.direction == AppListNetworkTransfersResponseItemsItemDirection.RECEIVED) "+" else "−"
                    val cpName = transfer.counterparty.name ?: transfer.counterparty.id
                    val cpMobile = transfer.counterparty.mobile?.let { " · $it" }.orEmpty()
                    val istTime = NetworkValidation.parseIsoMillis(transfer.createdAt)
                        ?.let { formatIstDateTime(it) }
                        ?: transfer.createdAt
                    KitListItem(
                        title = "$cpName$cpMobile",
                        subtitle = "$istTime · $sign${formatRupees(transfer.total)}",
                        trailing = {
                            KitStatusPill(
                                status = status,
                                label = transfer.status.name.lowercase().replaceFirstChar { it.uppercase() },
                            )
                        },
                        onClick = { onOpenTransfer(transfer.id) },
                        modifier = Modifier.testTag("network-history-row"),
                    )
                }

                if (state.historyCursorStack.isNotEmpty() || state.historyNextCursor != null) {
                    item {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            KitButton(
                                label = "Previous",
                                onClick = onPreviousHistoryPage,
                                variant = KitButtonVariant.Outline,
                                enabled = state.historyCursorStack.isNotEmpty(),
                                size = KitButtonSize.Sm,
                            )
                            KitButton(
                                label = "Next",
                                onClick = onNextHistoryPage,
                                variant = KitButtonVariant.Outline,
                                enabled = state.historyNextCursor != null,
                                size = KitButtonSize.Sm,
                            )
                        }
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
private fun SendTransferFormCard(
    state: NetworkUiState,
    onMemberSearchChange: (String) -> Unit,
    onRetryMembers: () -> Unit,
    onSelectMember: (AppListNetworkMembersResponseItemsItem) -> Unit,
    onNextMembersPage: () -> Unit,
    onResetMembersPage: () -> Unit,
    onIdentifierChange: (String) -> Unit,
    onAmountChange: (String) -> Unit,
    onRemarksChange: (String) -> Unit,
) {
    KitCard {
        if (state.kind == NetworkKind.CREDIT) {
            KitTextField(
                value = state.memberSearch,
                onValueChange = onMemberSearchChange,
                label = "Search network agent",
                placeholder = "Name or mobile number",
                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                maxLength = 100,
                modifier = Modifier.testTag("network-member-search"),
            )

            if (state.membersError != null) {
                KitErrorState(
                    title = "Could not load network agents",
                    message = state.membersError,
                    retryLabel = "Retry",
                    onRetry = onRetryMembers,
                )
            } else {
                KitSearchSelect(
                    label = "Network agent",
                    options = state.members,
                    selected = state.selectedMember,
                    onSelect = onSelectMember,
                    optionLabel = { member ->
                        "${member.name} (${member.mobile}) · ${NetworkValidation.memberStatusLabel(member.status, member.consented)}"
                    },
                    placeholder = if (state.loadingMembers) "Loading agents…" else "Select network agent",
                    searchPlaceholder = "Filter loaded agents…",
                    error = state.fieldErrors.recipient,
                    modifier = Modifier.testTag("network-member-picker"),
                )
            }

            if (state.membersCursorStack.isNotEmpty() || state.membersNextCursor != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                ) {
                    if (state.membersCursorStack.isNotEmpty()) {
                        KitButton(
                            label = "First matches",
                            onClick = onResetMembersPage,
                            variant = KitButtonVariant.Outline,
                            size = KitButtonSize.Sm,
                        )
                    }
                    if (state.membersNextCursor != null) {
                        KitButton(
                            label = "More matches",
                            onClick = onNextMembersPage,
                            variant = KitButtonVariant.Outline,
                            size = KitButtonSize.Sm,
                        )
                    }
                }
            }
        } else {
            KitTextField(
                value = state.identifierInput,
                onValueChange = onIdentifierChange,
                label = "Agent ID or mobile number",
                placeholder = "10-digit mobile or agent UUID",
                error = state.fieldErrors.recipient,
                maxLength = 36,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
                modifier = Modifier.testTag("network-identifier-input"),
            )
        }

        KitTextField(
            value = state.amountInput,
            onValueChange = onAmountChange,
            label = "Amount (₹)",
            placeholder = "Enter amount (min ₹1)",
            error = state.fieldErrors.amount,
            maxLength = 10,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            modifier = Modifier.testTag("network-amount-input"),
        )

        KitTextField(
            value = state.remarksInput,
            onValueChange = onRemarksChange,
            label = "Remarks (optional)",
            placeholder = "Optional note",
            maxLength = 140,
            modifier = Modifier.testTag("network-remarks-input"),
        )
    }
}

@Composable
fun NetworkConfirmScreen(
    state: NetworkUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onAuthorizeTransfer: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val quote = state.quote

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = "Review transfer",
                onBack = onBack,
            )
        },
        bottomBar = {
            if (quote != null) {
                KitStickyBottomBar {
                    KitButton(
                        label = "Continue to TPIN",
                        onClick = onAuthorizeTransfer,
                        loading = state.submitting,
                        busyLabel = "Submitting…",
                        leadingIcon = Icons.Filled.Send,
                        size = KitButtonSize.Lg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("network-authorize-transfer"),
                    )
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
            if (quote == null) {
                KitEmptyState(
                    title = "Quote unavailable",
                    description = "Go back and enter recipient and amount.",
                    actionLabel = "Back",
                    onAction = onBack,
                )
            } else {
                KitCard {
                    Text(
                        text = formatRupees(quote.total),
                        style = KitTheme.type.pageTitle,
                        color = colors.textPrimary,
                        modifier = Modifier.testTag("network-quote-total"),
                    )
                    Text(
                        text = amountInWords(quote.total),
                        style = KitTheme.type.small,
                        color = colors.textSecondary,
                    )
                }

                KitCard {
                    val rows = buildList {
                        add(KitKeyValueRow("Transfer type", state.kind.label))
                        add(KitKeyValueRow("Recipient", quote.recipient.name))
                        add(KitKeyValueRow("Mobile number", quote.recipient.mobile))
                        add(KitKeyValueRow("Amount", formatRupees(quote.amount)))
                        add(KitKeyValueRow("Service fee", formatRupees(quote.fee)))
                        add(KitKeyValueRow("Total wallet debit", formatRupees(quote.total)))
                        add(
                            KitKeyValueRow(
                                "Transfer limits",
                                "${formatRupees(quote.minAmount)}–${formatRupees(quote.maxAmount)}",
                            ),
                        )
                        if (state.remarksInput.isNotBlank()) {
                            add(KitKeyValueRow("Remarks", state.remarksInput.trim()))
                        }
                    }
                    KitKeyValueList(rows = rows)
                }

                Text(
                    text = "You will be asked to enter your 6-digit TPIN to authorize this transfer.",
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

@Composable
fun NetworkPendingScreen(
    state: NetworkUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onCheckStatus: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val pending = state.pending

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = "Transfer pending",
                onBack = onBack,
            )
        },
        bottomBar = {
            KitStickyBottomBar {
                KitButton(
                    label = "Check status",
                    onClick = onCheckStatus,
                    loading = pending?.checking == true,
                    busyLabel = "Checking…",
                    leadingIcon = Icons.Filled.Refresh,
                    size = KitButtonSize.Lg,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("network-check-status"),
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
                KitStatusPill(status = KitStatus.Pending, label = "Pending")
                Spacer(modifier = Modifier.height(KitTheme.spacing.xs))
                Text(
                    text = pending?.message ?: "The transfer is processing. Check status before trying again.",
                    style = KitTheme.type.body,
                    color = colors.textPrimary,
                )
                pending?.transferId?.let { id ->
                    KitKeyValueList(rows = listOf(KitKeyValueRow("Transfer ID", id)))
                }
            }
            KitAlertBanner(
                severity = KitAlertSeverity.Warning,
                message = "Do not retry this transfer until you check the final status.",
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
fun NetworkReceiptScreen(
    state: NetworkUiState,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onDone: () -> Unit,
) {
    val context = LocalContext.current
    val transfer = state.receiptTransfer

    Scaffold(
        containerColor = KitTheme.colors.background,
        topBar = {
            KitTopAppBar(
                title = "Transfer receipt",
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
                state.loadingReceipt && transfer == null -> {
                    Column(
                        modifier = Modifier.padding(KitTheme.spacing.lg),
                        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                    ) {
                        KitSkeletonCard()
                        KitSkeletonCard()
                    }
                }
                state.receiptError != null && transfer == null -> {
                    Column(modifier = Modifier.padding(KitTheme.spacing.lg)) {
                        KitErrorState(
                            title = "Transfer details unavailable",
                            message = state.receiptError,
                            retryLabel = "Retry",
                            onRetry = onRetry,
                        )
                    }
                }
                transfer != null -> {
                    val receiptModel = remember(transfer) { buildNetworkReceiptModel(transfer) }
                    ReceiptScreen(
                        receipt = receiptModel,
                        onShare = {
                            val uri = createReceiptImageUri(context, receiptModel)
                            shareReceipt(context, uri)
                        },
                        onDone = onDone,
                    )
                }
            }
        }
    }
}

private fun buildNetworkReceiptModel(transfer: AppGetNetworkTransferResponse): ReceiptModel {
    val sent = transfer.direction == AppGetNetworkTransferResponseDirection.SENT
    val serviceLabel = if (transfer.kind == AppGetNetworkTransferResponseKind.CREDIT) {
        "Credit to network"
    } else {
        "Inter-network transfer"
    }
    val status = when (transfer.status) {
        AppGetNetworkTransferResponseStatus.SUCCESS -> ReceiptStatus.SUCCESS
        AppGetNetworkTransferResponseStatus.PENDING -> ReceiptStatus.PENDING
        AppGetNetworkTransferResponseStatus.FAILED -> ReceiptStatus.FAILED
    }
    val rows = buildList {
        add(ReceiptRow("service", "Service", serviceLabel))
        add(
            ReceiptRow(
                "counterpartyName",
                if (sent) "Recipient" else "Sender",
                transfer.counterparty.name ?: transfer.counterparty.id,
            ),
        )
        add(ReceiptRow("counterpartyId", if (sent) "Recipient ID" else "Sender ID", transfer.counterparty.id))
        transfer.counterparty.mobile?.let { mobile ->
            add(ReceiptRow("mobile", "Mobile number", mobile))
        }
        add(ReceiptRow("amount", "Amount", formatRupees(transfer.amount)))
        if (sent) {
            add(ReceiptRow("fee", "Service fee", formatRupees(transfer.fee)))
        }
        transfer.remarks?.takeIf { it.isNotBlank() }?.let { remarks ->
            add(ReceiptRow("remarks", "Remarks", remarks))
        }
    }
    val occurredMs = NetworkValidation.parseIsoMillis(transfer.completedAt ?: transfer.createdAt)
        ?: System.currentTimeMillis()
    return ReceiptModel(
        title = AgentStrings.forLocale().receiptNeutralTitle,
        status = status,
        amountPaise = transfer.total,
        rows = rows,
        reference = transfer.id,
        occurredAtMillis = occurredMs,
        message = transfer.message,
    )
}
