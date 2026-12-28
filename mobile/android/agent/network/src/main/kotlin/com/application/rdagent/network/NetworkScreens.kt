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
import androidx.compose.material.icons.filled.Send
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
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
import androidx.compose.ui.unit.dp
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponse
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponseDirection
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponseKind
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponseStatus
import com.application.rdagent.common.api.generated.AppListNetworkMembersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListNetworkMembersResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListNetworkTransfersResponseItemsItemDirection
import com.application.rdagent.common.api.generated.AppListNetworkTransfersResponseItemsItemStatus
import com.application.rdagent.common.ui.AgentAmountField
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.AgentStrings
import com.application.rdagent.common.ui.rememberAgentStrings
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReceiptRow
import com.application.rdagent.common.ui.ReceiptScreen
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.rememberAmountInWords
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
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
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
    onSelectReversalMember: (AppListNetworkMembersResponseItemsItem) -> Unit = {},
    onClearReversalMember: () -> Unit = {},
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
    val strings = rememberNetworkStrings()

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.title,
                onBack = onBack,
            )
        },
        bottomBar = {
            if (state.canSend && !(state.kind == NetworkKind.REVERSAL && state.selectedMember == null)) {
                KitStickyBottomBar {
                    KitButton(
                        label = if (state.kind == NetworkKind.REVERSAL) strings.reviewReversalButton else strings.reviewTransferButton,
                        onClick = onReviewAndQuote,
                        loading = state.quoting,
                        busyLabel = strings.quotingLabel,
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
                        title = strings.pendingTransferFoundTitle,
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
                        label = strings.availableBalanceLabel,
                        textStyle = KitTheme.type.small,
                    )
                }
            }

            item {
                KitSegmentedTabs(
                    tabs = NetworkKind.entries,
                    selected = state.kind,
                    onSelect = onSelectKind,
                    tabLabel = { strings.kindLabel(it) },
                    tabTestTag = { "network-kind-${it.name.lowercase()}" },
                    modifier = Modifier.testTag("network-kind-tabs"),
                )
            }

            if (state.loadingProfile && !state.profileLoaded) {
                item { KitSkeletonCard() }
            } else if (!state.canSend) {
                item {
                    KitAlertBanner(
                        severity = KitAlertSeverity.Info,
                        message = strings.receivedOnlyInfo,
                    )
                }
            } else if (state.kind == NetworkKind.REVERSAL) {
                item {
                    ReversalSectionCard(
                        state = state,
                        strings = strings,
                        onMemberSearchChange = onMemberSearchChange,
                        onRetryMembers = onRetryMembers,
                        onSelectReversalMember = onSelectReversalMember,
                        onClearReversalMember = onClearReversalMember,
                        onNextMembersPage = onNextMembersPage,
                        onResetMembersPage = onResetMembersPage,
                        onAmountChange = onAmountChange,
                        onRemarksChange = onRemarksChange,
                    )
                }
            } else {
                item {
                    SendTransferFormCard(
                        state = state,
                        strings = strings,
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
                        text = when {
                            state.kind == NetworkKind.REVERSAL -> strings.reversalHistoryTitle
                            state.canSend -> strings.transferHistoryTitle
                            else -> strings.receivedCreditsTitle
                        },
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                    )
                    KitButton(
                        label = strings.refreshButton,
                        onClick = onRefreshHistory,
                        variant = KitButtonVariant.Outline,
                        leadingIcon = Icons.Filled.Refresh,
                        size = KitButtonSize.Sm,
                        modifier = Modifier.testTag("network-history-refresh"),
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
                            val isSelected = state.directionFilter == filter
                            FilterChip(
                                selected = isSelected,
                                onClick = { onSelectDirectionFilter(filter) },
                                label = { Text(strings.directionFilterLabel(filter)) },
                                colors = FilterChipDefaults.filterChipColors(
                                    containerColor = colors.surface,
                                    labelColor = colors.textPrimary,
                                    selectedContainerColor = colors.primarySubtle,
                                    selectedLabelColor = colors.primary,
                                ),
                                border = FilterChipDefaults.filterChipBorder(
                                    enabled = true,
                                    selected = isSelected,
                                    borderColor = colors.border,
                                    selectedBorderColor = colors.primary,
                                    borderWidth = 1.dp,
                                    selectedBorderWidth = 1.dp,
                                ),
                                modifier = Modifier.testTag("network-filter-${filter.name.lowercase()}"),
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
                        title = strings.transferHistoryUnavailable,
                        message = state.historyError,
                        retryLabel = strings.retryLabel,
                        onRetry = onRefreshHistory,
                    )
                }
            } else if (state.historyItems.isEmpty()) {
                item {
                    KitEmptyState(
                        title = if (state.kind == NetworkKind.REVERSAL) strings.noReversalsTitle else strings.noTransfersTitle,
                        description = if (state.kind == NetworkKind.REVERSAL) strings.noReversalsDescription else strings.noTransfersDescription,
                        actionLabel = if (state.directionFilter == NetworkDirectionFilter.ALL) {
                            strings.refreshButton
                        } else {
                            strings.showAllTransfers
                        },
                        onAction = {
                            if (state.directionFilter == NetworkDirectionFilter.ALL) {
                                onRefreshHistory()
                            } else {
                                onSelectDirectionFilter(NetworkDirectionFilter.ALL)
                            }
                        },
                        modifier = Modifier.testTag("network-history-empty"),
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
                            Column(horizontalAlignment = Alignment.End) {
                                KitStatusPill(
                                    status = status,
                                    label = when (transfer.status) {
                                        AppListNetworkTransfersResponseItemsItemStatus.SUCCESS -> strings.statusSuccess
                                        AppListNetworkTransfersResponseItemsItemStatus.PENDING -> strings.pendingBadge
                                        AppListNetworkTransfersResponseItemsItemStatus.FAILED -> strings.statusFailed
                                    },
                                )
                                KitButton(
                                    label = if (transfer.status == AppListNetworkTransfersResponseItemsItemStatus.SUCCESS) {
                                        strings.historyInvoice
                                    } else {
                                        strings.historyDetails
                                    },
                                    onClick = { onOpenTransfer(transfer.id) },
                                    variant = KitButtonVariant.Text,
                                    size = KitButtonSize.Sm,
                                    modifier = Modifier.testTag("network-history-details-${transfer.id}"),
                                )
                            }
                        },
                        onClick = { onOpenTransfer(transfer.id) },
                        modifier = Modifier.testTag("network-history-row-${transfer.id}"),
                    )
                }

                if (state.historyCursorStack.isNotEmpty() || state.historyNextCursor != null) {
                    item {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            KitButton(
                                label = strings.previousButton,
                                onClick = onPreviousHistoryPage,
                                variant = KitButtonVariant.Outline,
                                enabled = state.historyCursorStack.isNotEmpty(),
                                size = KitButtonSize.Sm,
                                modifier = Modifier.testTag("network-history-prev"),
                            )
                            KitButton(
                                label = strings.nextButton,
                                onClick = onNextHistoryPage,
                                variant = KitButtonVariant.Outline,
                                enabled = state.historyNextCursor != null,
                                size = KitButtonSize.Sm,
                                modifier = Modifier.testTag("network-history-next"),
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
    strings: NetworkMessageSet,
    onRetryMembers: () -> Unit,
    onSelectMember: (AppListNetworkMembersResponseItemsItem) -> Unit,
    onSelectReversalMember: (AppListNetworkMembersResponseItemsItem) -> Unit = {},
    onClearReversalMember: () -> Unit = {},
    onNextMembersPage: () -> Unit,
    onResetMembersPage: () -> Unit,
    onIdentifierChange: (String) -> Unit,
    onAmountChange: (String) -> Unit,
    onRemarksChange: (String) -> Unit,
) {
    val formFocus = rememberKitFormFocusState("recipient", "amount")
    val errorMap = remember(state.fieldErrors) {
        mapOf(
            "recipient" to state.fieldErrors.recipient,
            "amount" to state.fieldErrors.amount,
        )
    }
    KitScrollToFirstErrorEffect(errors = errorMap, formState = formFocus)
    KitCard {
        if (state.kind == NetworkKind.CREDIT) {
            if (state.membersError != null) {
                KitErrorState(
                    title = strings.couldNotLoadAgents,
                    message = state.membersError,
                    retryLabel = strings.retryLabel,
                    onRetry = onRetryMembers,
                    modifier = Modifier.testTag("network-members-error"),
                )
            } else {
                KitSearchSelect(
                    label = strings.networkAgentLabel,
                    options = state.members,
                    selected = state.selectedMember,
                    onSelect = onSelectMember,
                    optionLabel = { member -> member.name },
                    optionSubtitle = { member ->
                        "${member.mobile} · ${NetworkValidation.memberStatusLabel(member.status, member.consented, strings)}"
                    },
                    placeholder = if (state.loadingMembers) strings.loadingAgentsPlaceholder else strings.networkAgentPlaceholder,
                    searchPlaceholder = strings.searchAgentPlaceholder,
                    emptyText = strings.noMatchingAgents,
                    error = state.fieldErrors.recipient,
                    modifier = Modifier.kitFormField(formFocus, "recipient", focusable = false).testTag("network-member-picker"),
                )
            }

            if (state.membersCursorStack.isNotEmpty() || state.membersNextCursor != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                ) {
                    if (state.membersCursorStack.isNotEmpty()) {
                        KitButton(
                            label = strings.firstMatchesLabel,
                            onClick = onResetMembersPage,
                            variant = KitButtonVariant.Outline,
                            size = KitButtonSize.Sm,
                            modifier = Modifier.testTag("network-members-first"),
                        )
                    }
                    if (state.membersNextCursor != null) {
                        KitButton(
                            label = strings.moreMatchesLabel,
                            onClick = onNextMembersPage,
                            variant = KitButtonVariant.Outline,
                            size = KitButtonSize.Sm,
                            modifier = Modifier.testTag("network-members-more"),
                        )
                    }
                }
            }
        } else {
            KitTextField(
                value = state.identifierInput,
                onValueChange = onIdentifierChange,
                label = strings.agentIdOrMobileLabel,
                placeholder = strings.agentIdOrMobilePlaceholder,
                error = state.fieldErrors.recipient,
                maxLength = 36,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
                modifier = Modifier.kitFormField(formFocus, "recipient").testTag("network-identifier-input"),
            )
        }

        AgentAmountField(
            value = state.amountInput,
            onValueChange = onAmountChange,
            label = strings.amountLabel,
            placeholder = strings.amountPlaceholder,
            error = state.fieldErrors.amount,
            maxLength = 10,
            modifier = Modifier.kitFormField(formFocus, "amount").testTag("network-amount-input"),
        )

        KitTextField(
            value = state.remarksInput,
            onValueChange = onRemarksChange,
            label = strings.remarksLabel,
            placeholder = strings.remarksPlaceholder,
            maxLength = 140,
            modifier = Modifier.testTag("network-remarks-input"),
        )
    }
}

@Composable
private fun ReversalSectionCard(
    state: NetworkUiState,
    strings: NetworkMessageSet,
    onMemberSearchChange: (String) -> Unit,
    onRetryMembers: () -> Unit,
    onSelectReversalMember: (AppListNetworkMembersResponseItemsItem) -> Unit,
    onClearReversalMember: () -> Unit,
    onNextMembersPage: () -> Unit,
    onResetMembersPage: () -> Unit,
    onAmountChange: (String) -> Unit,
    onRemarksChange: (String) -> Unit,
) {
    val colors = KitTheme.colors
    val member = state.selectedMember
    val formFocus = rememberKitFormFocusState("amount")
    KitScrollToFirstErrorEffect(errors = mapOf("amount" to state.fieldErrors.amount), formState = formFocus)
    KitCard(modifier = Modifier.testTag("network-reversal")) {
        if (member == null) {
            Text(
                text = strings.reversalMembersTitle,
                style = KitTheme.type.sectionTitle,
                color = colors.textPrimary,
            )
            KitTextField(
                value = state.memberSearch,
                onValueChange = onMemberSearchChange,
                label = strings.searchAgentPlaceholder,
                placeholder = strings.searchAgentPlaceholder,
                maxLength = 100,
                modifier = Modifier.testTag("network-members-search"),
            )
            when {
                state.loadingMembers && state.members.isEmpty() -> {
                    KitSkeletonCard(modifier = Modifier.testTag("network-members-loading"))
                }
                state.membersError != null -> {
                    KitErrorState(
                        title = strings.couldNotLoadAgents,
                        message = state.membersError,
                        retryLabel = strings.retryLabel,
                        onRetry = onRetryMembers,
                        modifier = Modifier.testTag("network-members-error"),
                    )
                }
                state.members.isEmpty() -> {
                    KitEmptyState(
                        title = strings.noMatchingAgents,
                        description = strings.searchAgentPlaceholder,
                        actionLabel = if (state.memberSearch.isBlank()) strings.retryLabel else strings.clearSearch,
                        onAction = { if (state.memberSearch.isBlank()) onRetryMembers() else onMemberSearchChange("") },
                        modifier = Modifier.testTag("network-members-empty"),
                    )
                }
                else -> {
                    Column(
                        modifier = Modifier.testTag("network-members"),
                        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                    ) {
                        state.members.forEachIndexed { index, item ->
                            val canReverse = item.status == AppListNetworkMembersResponseItemsItemStatus.ACTIVE && item.reversible
                            val consentLabel = if (item.reversible) strings.consentAcceptedLabel else strings.consentRequiredLabel
                            KitListItem(
                                title = "${item.name} · ${item.mobile}",
                                subtitle = "${strings.memberBalanceLabel}: ${formatRupees(item.balance)} · $consentLabel",
                                trailing = if (canReverse) {
                                    {
                                        KitButton(
                                            label = strings.reverseActionLabel,
                                            onClick = { onSelectReversalMember(item) },
                                            size = KitButtonSize.Sm,
                                            modifier = Modifier.testTag("network-members-reverse-$index"),
                                        )
                                    }
                                } else {
                                    null
                                },
                                modifier = Modifier.testTag("network-members-row-$index"),
                            )
                        }
                    }
                }
            }
            if (state.membersCursorStack.isNotEmpty() || state.membersNextCursor != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                ) {
                    if (state.membersCursorStack.isNotEmpty()) {
                        KitButton(
                            label = strings.firstMatchesLabel,
                            onClick = onResetMembersPage,
                            variant = KitButtonVariant.Outline,
                            size = KitButtonSize.Sm,
                            modifier = Modifier.testTag("network-members-first"),
                        )
                    }
                    if (state.membersNextCursor != null) {
                        KitButton(
                            label = strings.moreMatchesLabel,
                            onClick = onNextMembersPage,
                            variant = KitButtonVariant.Outline,
                            size = KitButtonSize.Sm,
                            modifier = Modifier.testTag("network-members-more"),
                        )
                    }
                }
            }
        } else {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("network-reversal-member"),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = member.name,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                    )
                    Text(
                        text = "${member.mobile} · ${formatRupees(member.balance)}",
                        style = KitTheme.type.small,
                        color = colors.textSecondary,
                    )
                }
                KitButton(
                    label = strings.changeMemberLabel,
                    onClick = onClearReversalMember,
                    variant = KitButtonVariant.Outline,
                    size = KitButtonSize.Sm,
                    enabled = !state.quoting && !state.submitting,
                    modifier = Modifier.testTag("network-reversal-change-member"),
                )
            }

            AgentAmountField(
                value = state.amountInput,
                onValueChange = onAmountChange,
                label = strings.amountLabel,
                placeholder = strings.reversalAmountPlaceholder,
                error = state.fieldErrors.amount,
                maxLength = 6,
                modifier = Modifier.kitFormField(formFocus, "amount").testTag("network-amount-input"),
            )

            val previewPaise = NetworkValidation.parseWholeRupeesPaise(state.amountInput)
            if (previewPaise != null) {
                Text(
                    text = rememberAmountInWords(previewPaise),
                    style = KitTheme.type.caption,
                    color = colors.textSecondary,
                    modifier = Modifier.testTag("network-amount-words"),
                )
            }

            KitTextField(
                value = state.remarksInput,
                onValueChange = onRemarksChange,
                label = strings.remarksLabel,
                placeholder = strings.reversalRemarksPlaceholder,
                error = state.fieldErrors.remarks,
                maxLength = 30,
                modifier = Modifier.testTag("network-remarks-input"),
            )
        }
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
    val strings = rememberNetworkStrings()
    val quote = state.quote
    val isReversal = state.kind == NetworkKind.REVERSAL

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = if (isReversal) strings.reviewReversalButton else strings.reviewTransferButton,
                onBack = onBack,
            )
        },
        bottomBar = {
            if (quote != null) {
                KitStickyBottomBar {
                    KitButton(
                        label = if (isReversal) strings.confirmReversalButton else strings.continueToTpinButton,
                        onClick = onAuthorizeTransfer,
                        loading = state.submitting,
                        busyLabel = strings.submittingLabel,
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
                    title = strings.quoteUnavailableTitle,
                    description = strings.quoteUnavailableDesc,
                    actionLabel = strings.backLabel,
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
                        text = rememberAmountInWords(quote.total),
                        style = KitTheme.type.small,
                        color = colors.textSecondary,
                    )
                }

                KitCard {
                    val rows = buildList {
                        add(KitKeyValueRow(strings.transferTypeLabel, strings.kindLabel(state.kind)))
                        add(KitKeyValueRow(if (isReversal) strings.memberRowLabel else strings.receiptRecipient, quote.recipient.name))
                        add(KitKeyValueRow(strings.receiptMobileNumber, quote.recipient.mobile))
                        add(KitKeyValueRow(strings.receiptAmount, formatRupees(quote.amount)))
                        add(KitKeyValueRow(strings.receiptServiceFee, formatRupees(quote.fee)))
                        add(
                            KitKeyValueRow(
                                if (isReversal) strings.walletCreditLabel else strings.totalDebitLabel,
                                formatRupees(quote.total),
                            ),
                        )
                        if (isReversal) {
                            add(KitKeyValueRow(strings.memberDebitLabel, formatRupees(quote.total)))
                        }
                        add(
                            KitKeyValueRow(
                                strings.limitsLabel,
                                "${formatRupees(quote.minAmount)}–${formatRupees(quote.maxAmount)}",
                            ),
                        )
                        if (state.remarksInput.isNotBlank()) {
                            add(KitKeyValueRow(strings.receiptRemarks, state.remarksInput.trim()))
                        }
                    }
                    KitKeyValueList(rows = rows)
                }

                Text(
                    text = if (isReversal) strings.reversalTpinHint else strings.transferTpinHint,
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
    onRetryReversal: (() -> Unit)? = null,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberNetworkStrings()
    val pending = state.pending
    val isReversal = pending?.isReversal == true

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = if (isReversal) strings.reversalPendingTitle else strings.transferPendingTitle,
                onBack = onBack,
            )
        },
        bottomBar = {
            KitStickyBottomBar {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                    KitButton(
                        label = strings.checkStatusButton,
                        onClick = onCheckStatus,
                        loading = pending?.checking == true,
                        busyLabel = strings.checkingLabel,
                        leadingIcon = Icons.Filled.Refresh,
                        size = KitButtonSize.Lg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("network-check-status"),
                    )
                    if (isReversal && pending?.idempotencyKey != null && onRetryReversal != null) {
                        KitButton(
                            label = strings.retryWithTpinButton,
                            onClick = onRetryReversal,
                            variant = KitButtonVariant.Outline,
                            enabled = !state.submitting && pending.checking != true,
                            size = KitButtonSize.Lg,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("network-retry-reversal"),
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
            KitCard {
                KitStatusPill(status = KitStatus.Pending, label = strings.pendingBadge)
                Spacer(modifier = Modifier.height(KitTheme.spacing.xs))
                Text(
                    text = pending?.message ?: strings.pendingFallback,
                    style = KitTheme.type.body,
                    color = colors.textPrimary,
                )
                pending?.transferId?.let { id ->
                    KitKeyValueList(rows = listOf(KitKeyValueRow(strings.transferIdLabel, id)))
                }
            }
            KitAlertBanner(
                severity = KitAlertSeverity.Warning,
                message = strings.doNotRetryWarning,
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
    onRaiseComplaint: ((String) -> Unit)? = null,
) {
    val agentStrings = rememberAgentStrings()
    val strings = rememberNetworkStrings()
    val context = LocalContext.current
    val transfer = state.receiptTransfer

    Scaffold(
        containerColor = KitTheme.colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.transferReceiptTitle,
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
                            title = strings.transferDetailsUnavailable,
                            message = state.receiptError,
                            retryLabel = strings.retryLabel,
                            onRetry = onRetry,
                        )
                    }
                }
                transfer != null -> {
                    val receiptModel = remember(transfer) { buildNetworkReceiptModel(transfer, strings, agentStrings) }
                    ReceiptScreen(
                        receipt = receiptModel,
                        onShare = {
                            val uri = createReceiptImageUri(context, receiptModel)
                            shareReceipt(context, uri)
                        },
                        onDone = onDone,
                        onRaiseComplaint = onRaiseComplaint?.let { cb -> { cb(transfer.id) } },
                    )
                }
            }
        }
    }
}

private fun buildNetworkReceiptModel(
    transfer: AppGetNetworkTransferResponse,
    strings: NetworkMessageSet = NetworkStrings.en,
    agentStrings: com.application.rdagent.common.ui.AgentMessageSet = AgentStrings.en,
): ReceiptModel {
    val sent = transfer.direction == AppGetNetworkTransferResponseDirection.SENT
    val serviceLabel = when (transfer.kind) {
        AppGetNetworkTransferResponseKind.CREDIT -> strings.serviceCreditToNetwork
        AppGetNetworkTransferResponseKind.INTER_NETWORK -> strings.serviceInterNetwork
        AppGetNetworkTransferResponseKind.REVERSAL -> strings.serviceNetworkReversal
    }
    val status = when (transfer.status) {
        AppGetNetworkTransferResponseStatus.SUCCESS -> ReceiptStatus.SUCCESS
        AppGetNetworkTransferResponseStatus.PENDING -> ReceiptStatus.PENDING
        AppGetNetworkTransferResponseStatus.FAILED -> ReceiptStatus.FAILED
    }
    val rows = buildList {
        add(ReceiptRow("service", agentStrings.receiptServiceLabel, serviceLabel))
        add(
            ReceiptRow(
                "counterpartyName",
                if (sent) strings.receiptRecipient else strings.receiptSender,
                transfer.counterparty.name ?: transfer.counterparty.id,
            ),
        )
        add(ReceiptRow("counterpartyId", if (sent) strings.receiptRecipientId else strings.receiptSenderId, transfer.counterparty.id))
        transfer.counterparty.mobile?.let { mobile ->
            add(ReceiptRow("mobile", strings.receiptMobileNumber, mobile))
        }
        add(ReceiptRow("amount", strings.receiptAmount, formatRupees(transfer.amount)))
        if (sent) {
            add(ReceiptRow("fee", strings.receiptServiceFee, formatRupees(transfer.fee)))
        }
        transfer.remarks?.takeIf { it.isNotBlank() }?.let { remarks ->
            add(ReceiptRow("remarks", strings.receiptRemarks, remarks))
        }
    }
    val occurredMs = NetworkValidation.parseIsoMillis(transfer.completedAt ?: transfer.createdAt)
        ?: System.currentTimeMillis()
    return ReceiptModel(
        title = agentStrings.receiptNeutralTitle,
        status = status,
        amountPaise = transfer.total,
        rows = rows,
        reference = transfer.id,
        occurredAtMillis = occurredMs,
        message = transfer.message,
    )
}
