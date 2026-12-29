package com.application.rdagent.dmt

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
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetTransactionResponseDmtChunksItemState
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItemMode
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItemState
import com.application.rdagent.common.api.generated.AppQuoteDmtResponse
import com.application.rdagent.common.ui.AgentAmountFieldWithPresets
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.AgentStrings
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.rememberAgentStrings
import com.application.rdagent.common.ui.rememberAmountInWords
import com.application.rdagent.common.ui.rememberBalanceRevealState
import com.application.rdagent.common.ui.formatRupees
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitSelectableTile
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitStepperHeader
import dev.rd.kit.ui.components.KitStickyBottomBar
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun DmtAmountScreen(
    state: DmtUiState,
    wallet: WalletBalance?,
    onBack: () -> Unit,
    onChangeSender: () -> Unit,
    onChangeBeneficiary: () -> Unit,
    onAmountChange: (String) -> Unit,
    onApplyQuickAmount: (Long) -> Unit,
    onSelectMode: (DmtMode) -> Unit,
    onRefreshQuote: () -> Unit,
    onContinueToConfirm: () -> Unit,
    sessionLocked: Boolean = false,
) {
    val colors = KitTheme.colors
    val dmtStrings = rememberDmtStrings()
    val strings = dmtStrings
    val balanceRevealState = rememberBalanceRevealState(sessionLocked = sessionLocked)
    val sender = state.sender
    val beneficiary = state.selectedBeneficiary
    val available = minOf(
        sender?.availableLimitPaise ?: 0L,
        wallet?.availablePaise ?: Long.MAX_VALUE,
    )
    val displayHelperLimit = if (balanceRevealState.value) {
        available
    } else {
        sender?.availableLimitPaise ?: 0L
    }
    val coolingDown = state.isCoolingDown(beneficiary?.id)
    val paise = DmtValidation.parseRupeesToPaise(state.amountInput)
    val words = paise?.let { rememberAmountInWords(it) }?.takeIf { it.isNotBlank() }

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = dmtStrings.transferAmountTitle,
                onBack = onBack,
            )
        },
        bottomBar = {
            KitStickyBottomBar {
                KitButton(
                    label = dmtStrings.reviewAndConfirm,
                    onClick = onContinueToConfirm,
                    loading = state.quotingTransfer,
                    busyLabel = dmtStrings.quotingLabel,
                    enabled = !coolingDown && !state.quotingTransfer && state.transferQuote != null,
                    size = KitButtonSize.Lg,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("dmt-amount-next"),
                )
            }
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("dmt-amount-list"),
            contentPadding = PaddingValues(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            item {
                KitStepperHeader(
                    stageLabel = dmtStrings.stageAmount,
                    currentStep = 3,
                    totalSteps = 4,
                    upNext = dmtStrings.stageConfirm,
                    stepCountLabel = rememberAgentStrings().stepProgressFormat(3, 4),
                )
            }

            if (coolingDown) {
                item {
                    KitAlertBanner(
                        severity = KitAlertSeverity.Warning,
                        title = dmtStrings.cooldownActiveTitle,
                        message = dmtStrings.cooldownMessage,
                    )
                }
            }

            if (sender != null && beneficiary != null) {
                item {
                    SummaryPairCard(
                        senderName = sender.name,
                        senderMobileMasked = maskedNumber(sender.mobile),
                        beneficiaryName = beneficiary.verifiedName ?: beneficiary.name,
                        beneficiaryDetail = "${beneficiary.bankName} · ${state.accountDisplay(beneficiary)} · ${beneficiary.ifsc}",
                        onChangeSender = onChangeSender,
                        onChangeBeneficiary = onChangeBeneficiary,
                        enabled = true,
                    )
                }
            }

            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        AgentAmountFieldWithPresets(
                            value = state.amountInput,
                            onValueChange = onAmountChange,
                            label = strings.amountLabel,
                            fieldModifier = Modifier.testTag("dmt-amount-input"),
                            placeholder = "0.00",
                            helperText = if (state.amountError == null && state.quoteError == null) {
                                strings.upToAmount(formatRupees(displayHelperLimit))
                            } else {
                                null
                            },
                            error = state.amountError ?: state.quoteError,
                            presetsRupees = DmtValidation.QUICK_AMOUNTS_RUPEES,
                            maxPaise = available,
                            onPresetSelected = onApplyQuickAmount,
                        )
                        if (wallet != null) {
                            MaskedBalance(
                                amountPaise = wallet.availablePaise,
                                onRefresh = null,
                                sessionLocked = sessionLocked,
                                label = strings.availableToSpendLabel,
                                textStyle = KitTheme.type.small,
                                revealState = balanceRevealState,
                                modifier = Modifier.testTag("dmt-available-to-spend"),
                            )
                        }
                        if (words != null) {
                            Text(
                                text = words,
                                style = KitTheme.type.small,
                                color = colors.textSecondary,
                            )
                        }
                    }
                }
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                    Text(
                        text = dmtStrings.transferModeLabel,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                    )
                    DmtMode.entries.forEach { modeOption ->
                        val title = if (modeOption == DmtMode.IMPS) "${modeOption.label} (${dmtStrings.recommended})" else modeOption.label
                        KitSelectableTile(
                            title = title,
                            subtitle = dmtStrings.modeDescription(modeOption),
                            selected = state.mode == modeOption,
                            onClick = { onSelectMode(modeOption) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("dmt-mode-${modeOption.apiValue}"),
                        )
                    }
                }
            }

            if (state.quoteExpired) {
                item {
                    KitAlertBanner(
                        severity = KitAlertSeverity.Warning,
                        title = dmtStrings.quoteExpiredTitle,
                        message = dmtStrings.quoteExpiredMessage,
                        modifier = Modifier.testTag("dmt-quote-expired"),
                    )
                }
            }

            if (state.quoteExpired || (state.quoteError != null && !state.quotingTransfer)) {
                item {
                    KitButton(
                        label = if (state.quoteExpired) dmtStrings.getNewFee else dmtStrings.retryFeeQuote,
                        onClick = onRefreshQuote,
                        variant = KitButtonVariant.Secondary,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            if (sender != null) {
                item {
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                            if (wallet != null && state.transferQuote != null) {
                                val afterTransferDisplay = if (balanceRevealState.value) {
                                    formatRupees(wallet.availablePaise - state.transferQuote.total)
                                } else {
                                    AgentStrings.balanceMask
                                }
                                Text(
                                    text = dmtStrings.afterTransfer(afterTransferDisplay),
                                    style = KitTheme.type.small,
                                    color = colors.textSecondary,
                                    modifier = Modifier.testTag("dmt-after-transfer"),
                                )
                                HorizontalDivider(color = colors.border)
                            }
                            SenderLimitMeter(
                                monthlyPaise = sender.monthlyLimitPaise,
                                usedPaise = sender.usedLimitPaise,
                                availablePaise = sender.availableLimitPaise,
                                thisTransferPaise = state.transferQuote?.amount ?: 0L,
                            )
                        }
                    }
                }
            }

            if (beneficiary != null && state.recentToBeneficiary.isNotEmpty()) {
                item {
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                            Text(
                                text = dmtStrings.recentTo(beneficiary.name),
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                            )
                            state.recentToBeneficiary.forEachIndexed { idx, row ->
                                if (idx > 0) HorizontalDivider(color = colors.border)
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column {
                                        Text(
                                            text = formatRupees(row.amount),
                                            style = KitTheme.type.bodyMedium,
                                            color = colors.textPrimary,
                                        )
                                        val modeText = if (row.mode == AppListReportResponseItemsItemMode.NEFT) "NEFT" else "IMPS"
                                        Text(
                                            text = "${formatIstDateTime(row.createdAt)} · $modeText",
                                            style = KitTheme.type.caption,
                                            color = colors.textSecondary,
                                        )
                                    }
                                    val pillStatus = when (row.state) {
                                        AppListReportResponseItemsItemState.SUCCESS -> KitStatus.Success
                                        AppListReportResponseItemsItemState.PENDING -> KitStatus.Pending
                                        AppListReportResponseItemsItemState.FAILED,
                                        AppListReportResponseItemsItemState.REVERSED,
                                        -> KitStatus.Failed
                                    }
                                    KitStatusPill(
                                        status = pillStatus,
                                        label = when (row.state) {
                                            AppListReportResponseItemsItemState.SUCCESS -> dmtStrings.statusSuccess
                                            AppListReportResponseItemsItemState.PENDING -> dmtStrings.statusPending
                                            AppListReportResponseItemsItemState.FAILED -> dmtStrings.statusFailed
                                            AppListReportResponseItemsItemState.REVERSED -> dmtStrings.statusReversed
                                        },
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
fun DmtConfirmScreen(
    state: DmtUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onChangeSender: () -> Unit,
    onChangeBeneficiary: () -> Unit,
    onGetNewFee: () -> Unit,
    onSubmitTransfer: () -> Unit,
    onDismissOutcome: () -> Unit,
    onRaiseComplaint: ((String?) -> Unit)? = null,
) {
    val colors = KitTheme.colors
    val dmtStrings = rememberDmtStrings()
    val strings = dmtStrings
    val sender = state.sender
    val beneficiary = state.selectedBeneficiary
    val quote = state.reviewQuote

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = dmtStrings.confirmTransferTitle,
                onBack = onBack,
            )
        },
        bottomBar = {
            KitStickyBottomBar {
                if (state.quoteExpired) {
                    KitButton(
                        label = dmtStrings.getNewFee,
                        onClick = onGetNewFee,
                        size = KitButtonSize.Lg,
                        modifier = Modifier.fillMaxWidth(),
                    )
                } else {
                    KitButton(
                        label = dmtStrings.continueToTpin,
                        onClick = onSubmitTransfer,
                        loading = state.submitting,
                        busyLabel = dmtStrings.submittingLabel,
                        enabled = quote != null && !state.submitting,
                        size = KitButtonSize.Lg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("dmt-confirm-submit"),
                    )
                }
            }
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("dmt-confirm-list"),
            contentPadding = PaddingValues(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            item {
                KitStepperHeader(
                    stageLabel = dmtStrings.stageConfirm,
                    currentStep = 4,
                    totalSteps = 4,
                    stepCountLabel = rememberAgentStrings().stepProgressFormat(4, 4),
                )
            }

            if (sender != null && beneficiary != null) {
                item {
                    SummaryPairCard(
                        senderName = sender.name,
                        senderMobileMasked = maskedNumber(sender.mobile),
                        beneficiaryName = beneficiary.verifiedName ?: beneficiary.name,
                        beneficiaryDetail = "${beneficiary.bankName} · ${state.accountDisplay(beneficiary)} · ${beneficiary.ifsc}",
                        onChangeSender = onChangeSender,
                        onChangeBeneficiary = onChangeBeneficiary,
                        enabled = !state.submitting,
                    )
                }
            }

            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = dmtStrings.transferModeLabel,
                            style = KitTheme.type.body,
                            color = colors.textSecondary,
                        )
                        Text(
                            text = state.mode.label,
                            style = KitTheme.type.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = colors.textPrimary,
                        )
                    }
                }
            }

            if (quote != null) {
                item {
                    FeeBreakdownCard(
                        quote = quote,
                        expired = state.quoteExpired,
                        modifier = Modifier.testTag("dmt-fee-breakdown"),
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
            onRaiseComplaint = onRaiseComplaint?.let { cb -> { cb(dialog.transactionId) } },
        )
    }
}

@Composable
fun DmtPendingScreen(
    state: DmtUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onCheckStatus: () -> Unit,
    onCheckChunkStatus: (String) -> Unit = {},
    onOpenChunkReceipt: (String) -> Unit = {},
    onDismissChunkReceipt: () -> Unit = {},
    onDismissOutcome: () -> Unit,
    onRaiseComplaint: ((String?) -> Unit)? = null,
) {
    val dmtStrings = rememberDmtStrings()
    val colors = KitTheme.colors
    val pending = state.pending
    val chunks = pending?.chunks.orEmpty()
    val hasPendingChunks = chunks.any { it.state == AppGetTransactionResponseDmtChunksItemState.PENDING }

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = if (chunks.isNotEmpty()) dmtStrings.splitResultsTitle else dmtStrings.pendingTitle,
                onBack = onBack,
            )
        },
        bottomBar = {
            if (chunks.isEmpty() || hasPendingChunks) {
                KitStickyBottomBar {
                    KitButton(
                        label = dmtStrings.checkStatus,
                        onClick = onCheckStatus,
                        loading = pending?.checking == true,
                        busyLabel = dmtStrings.checkingLabel,
                        size = KitButtonSize.Lg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("dmt-pending-check"),
                    )
                }
            }
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("dmt-pending-list"),
            contentPadding = PaddingValues(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            item {
                KitAlertBanner(
                    severity = if (chunks.isNotEmpty() && !hasPendingChunks) KitAlertSeverity.Success else KitAlertSeverity.Warning,
                    title = when {
                        chunks.isNotEmpty() && !hasPendingChunks -> dmtStrings.splitProcessedTitle
                        chunks.isNotEmpty() -> dmtStrings.splitProgressTitle
                        pending?.transactionId != null -> dmtStrings.pendingTitle
                        else -> dmtStrings.statusUnknownTitle
                    },
                    message = pending?.message ?: dmtStrings.checkBeforeResend,
                )
            }
            if (chunks.isEmpty() || hasPendingChunks) {
                item {
                    Text(
                        text = dmtStrings.cooldownMessage,
                        style = KitTheme.type.small,
                        color = colors.textSecondary,
                    )
                }
            }
            pending?.transactionId?.let { id ->
                item {
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        KitKeyValueList(
                            rows = listOf(KitKeyValueRow(dmtStrings.transactionIdLabel, id)),
                        )
                    }
                }
                if (onRaiseComplaint != null) {
                    item {
                        KitButton(
                            label = rememberAgentStrings().raiseComplaint,
                            onClick = { onRaiseComplaint(id) },
                            variant = KitButtonVariant.Outline,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("dmt-pending-raise-complaint"),
                        )
                    }
                }
            }
            items(chunks.size) { idx ->
                val chunk = chunks[idx]
                val statusPill = when (chunk.state) {
                    AppGetTransactionResponseDmtChunksItemState.SUCCESS -> KitStatus.Success to dmtStrings.statusSuccess
                    AppGetTransactionResponseDmtChunksItemState.PENDING -> KitStatus.Pending to dmtStrings.statusPending
                    AppGetTransactionResponseDmtChunksItemState.FAILED -> KitStatus.Failed to dmtStrings.statusFailed
                    AppGetTransactionResponseDmtChunksItemState.REVERSED -> KitStatus.Neutral to dmtStrings.statusReversed
                }
                KitCard(modifier = Modifier.fillMaxWidth().testTag("dmt-chunk-card-${chunk.index}")) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "${dmtStrings.splitRow(chunk.index)} · ${formatRupees(chunk.amountPaise)}",
                                style = KitTheme.type.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = colors.textPrimary,
                            )
                            KitStatusPill(label = statusPill.second, status = statusPill.first)
                        }
                        KitKeyValueList(
                            rows = listOf(
                                KitKeyValueRow(dmtStrings.receiptFee, formatRupees(chunk.feePaise)),
                                KitKeyValueRow(dmtStrings.referenceLabel, chunk.reference),
                            ),
                        )
                        chunk.message?.let { msg ->
                            Text(
                                text = msg,
                                style = KitTheme.type.small,
                                color = colors.textSecondary,
                            )
                        }
                        if (chunk.state == AppGetTransactionResponseDmtChunksItemState.PENDING) {
                            KitButton(
                                label = dmtStrings.checkStatus,
                                onClick = { onCheckChunkStatus(chunk.id) },
                                loading = chunk.checking,
                                variant = KitButtonVariant.Outline,
                                size = KitButtonSize.Sm,
                                modifier = Modifier.fillMaxWidth().testTag("dmt-chunk-check-${chunk.index}"),
                            )
                        } else if (chunk.state == AppGetTransactionResponseDmtChunksItemState.SUCCESS) {
                            KitButton(
                                label = dmtStrings.viewReceipt,
                                onClick = { onOpenChunkReceipt(chunk.id) },
                                loading = pending?.loadingChunkReceiptId == chunk.id,
                                variant = KitButtonVariant.Secondary,
                                size = KitButtonSize.Sm,
                                modifier = Modifier.fillMaxWidth().testTag("dmt-chunk-receipt-${chunk.index}"),
                            )
                        }
                    }
                }
            }
        }
    }

    pending?.chunkReceipt?.let { r ->
        val dmtStrings = rememberDmtStrings()
        KitModalDialog(
            title = AgentStrings.forLocale().receiptNeutralTitle,
            onDismissRequest = onDismissChunkReceipt,
            confirmLabel = dmtStrings.closeLabel,
            onConfirm = onDismissChunkReceipt,
        ) {
            KitKeyValueList(
                rows = buildList {
                    if (pending.chunkReceiptIndex != null && pending.chunks.size > 1) {
                        add(
                            KitKeyValueRow(
                                dmtStrings.transferPartLabel,
                                dmtStrings.transferPartFormat(pending.chunkReceiptIndex, pending.chunks.size),
                            ),
                        )
                    }
                    add(KitKeyValueRow(dmtStrings.receiptBeneficiary, r.beneficiaryName))
                    add(KitKeyValueRow(dmtStrings.receiptBank, r.bankName))
                    add(KitKeyValueRow(dmtStrings.receiptAccountNumber, r.accountNumber))
                    add(KitKeyValueRow(dmtStrings.receiptIfsc, r.ifsc))
                    r.mode?.let { add(KitKeyValueRow(dmtStrings.receiptMode, it.uppercase())) }
                    add(KitKeyValueRow(dmtStrings.receiptAmount, formatRupees(r.amount)))
                    add(KitKeyValueRow(dmtStrings.receiptFee, formatRupees(r.fee)))
                    add(KitKeyValueRow(dmtStrings.receiptTotal, formatRupees(r.amount + r.fee)))
                    add(KitKeyValueRow(dmtStrings.receiptBankReference, r.bankRef))
                    r.completedAt?.let { add(KitKeyValueRow(dmtStrings.receiptCompleted, formatIstDateTime(it))) }
                },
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
            onRaiseComplaint = onRaiseComplaint?.let { cb -> { cb(dialog.transactionId) } },
        )
    }
}

@Composable
private fun SummaryPairCard(
    senderName: String,
    senderMobileMasked: String,
    beneficiaryName: String,
    beneficiaryDetail: String,
    onChangeSender: () -> Unit,
    onChangeBeneficiary: () -> Unit,
    enabled: Boolean,
) {
    val dmtStrings = rememberDmtStrings()
    val colors = KitTheme.colors
    KitCard(modifier = Modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(text = dmtStrings.senderLabel, style = KitTheme.type.caption, color = colors.textSecondary)
                    Text(text = "$senderName · $senderMobileMasked", style = KitTheme.type.bodyMedium, color = colors.textPrimary)
                }
                KitButton(
                    label = dmtStrings.change,
                    onClick = onChangeSender,
                    enabled = enabled,
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                )
            }
            HorizontalDivider(color = colors.border)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(text = dmtStrings.beneficiaryLabel, style = KitTheme.type.caption, color = colors.textSecondary)
                    Text(text = beneficiaryName, style = KitTheme.type.bodyMedium, color = colors.textPrimary)
                    Text(text = beneficiaryDetail, style = KitTheme.type.caption, color = colors.textSecondary)
                }
                KitButton(
                    label = dmtStrings.change,
                    onClick = onChangeBeneficiary,
                    enabled = enabled,
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                )
            }
        }
    }
}

@Composable
private fun FeeBreakdownCard(
    quote: AppQuoteDmtResponse,
    expired: Boolean,
    modifier: Modifier = Modifier,
) {
    val dmtStrings = rememberDmtStrings()
    val colors = KitTheme.colors
    KitCard(modifier = modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
            Text(
                text = dmtStrings.feeBreakdownTitle,
                style = KitTheme.type.sectionTitle,
                color = colors.textPrimary,
            )
            val rows = buildList {
                add(KitKeyValueRow(dmtStrings.amountSentLabel, formatRupees(quote.amount)))
                add(KitKeyValueRow(dmtStrings.customerFeeLabel, formatRupees(quote.fee)))
                add(KitKeyValueRow(dmtStrings.cashToCollectLabel, formatRupees(quote.total)))
                add(KitKeyValueRow(dmtStrings.walletDebitLabel, formatRupees(quote.total)))
            }
            KitKeyValueList(rows = rows)
            val split = quote.split
            if (split != null && split.chunks.size > 1) {
                Spacer(modifier = Modifier.height(KitTheme.spacing.xs))
                Text(
                    text = dmtStrings.splitPlan(split.chunks.size),
                    style = KitTheme.type.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = colors.textPrimary,
                )
                KitKeyValueList(
                    rows = split.chunks.mapIndexed { idx, chunk ->
                        KitKeyValueRow(
                            dmtStrings.splitRow(idx + 1),
                            dmtStrings.amountPlusFee(formatRupees(chunk.amount), formatRupees(chunk.fee)),
                        )
                    },
                )
            }
            if (expired) {
                Spacer(modifier = Modifier.height(KitTheme.spacing.xs))
                KitAlertBanner(
                    severity = KitAlertSeverity.Warning,
                    title = dmtStrings.quoteExpiredTitle,
                    message = dmtStrings.quoteExpiredMessage,
                )
            }
        }
    }
}
