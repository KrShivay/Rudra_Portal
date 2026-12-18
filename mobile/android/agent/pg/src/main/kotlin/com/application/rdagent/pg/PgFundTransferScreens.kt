package com.application.rdagent.pg

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.formatRupees
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun PgIntraFtScreen(
    state: PgIntraFtUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onRefreshWallet: () -> Unit,
    onMobileChange: (String) -> Unit,
    onLookupRecipient: () -> Unit,
    onClearRecipient: () -> Unit,
    onAmountChange: (String) -> Unit,
    onCustomChargeChange: (String) -> Unit,
    onQuote: () -> Unit,
    onSubmit: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberPgStrings()
    val tStrings = rememberPgTransferStrings()
    val listState = rememberLazyListState()
    val mobileFocus = remember { FocusRequester() }
    val amountFocus = remember { FocusRequester() }
    val chargeFocus = remember { FocusRequester() }

    LaunchedEffect(state.validationErrorTick) {
        if (state.validationErrorTick == 0) return@LaunchedEffect
        val err = state.fieldErrors
        when {
            err.recipientMobile != null -> {
                listState.animateScrollToItem(1)
                runCatching { mobileFocus.requestFocus() }
            }
            err.amount != null -> {
                listState.animateScrollToItem(2)
                runCatching { amountFocus.requestFocus() }
            }
            err.customCharge != null -> {
                listState.animateScrollToItem(2)
                runCatching { chargeFocus.requestFocus() }
            }
        }
    }

    Scaffold(
        containerColor = colors.background,
        topBar = { KitTopAppBar(title = tStrings.intraFtTitle, onBack = onBack) },
    ) { padding ->
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("pg-intra-list"),
            contentPadding = PaddingValues(KitTheme.spacing.md),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            // 0: Wallet
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    MaskedBalance(
                        amountPaise = state.walletBalancePaise,
                        onRefresh = onRefreshWallet,
                        refreshing = state.walletLoading,
                        label = strings.pgWalletLabel,
                        modifier = Modifier.testTag("pg-intra-wallet"),
                    )
                }
            }

            if (state.loadingConfig && state.transferConfig == null) {
                item { KitSkeletonCard() }
                return@LazyColumn
            }

            // 1: Recipient lookup
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(text = tStrings.recipientMobileLabel, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                            if (state.recipient != null) {
                                KitButton(
                                    label = strings.changeCustomer,
                                    onClick = onClearRecipient,
                                    variant = KitButtonVariant.Text,
                                    size = KitButtonSize.Sm,
                                )
                            }
                        }
                        if (state.recipient == null) {
                            KitTextField(
                                value = state.recipientMobileInput,
                                onValueChange = onMobileChange,
                                label = tStrings.recipientMobileLabel,
                                placeholder = strings.customerMobilePlaceholder,
                                error = state.fieldErrors.recipientMobile,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .focusRequester(mobileFocus)
                                    .testTag("pg-intra-mobile"),
                            )
                            KitButton(
                                label = tStrings.lookupRecipientAction,
                                onClick = onLookupRecipient,
                                loading = state.lookingUpRecipient,
                                modifier = Modifier.fillMaxWidth().testTag("pg-intra-lookup"),
                            )
                        } else {
                            KitKeyValueList(
                                rows = listOfNotNull(
                                    KitKeyValueRow(strings.holderNameLabel, state.recipient.name),
                                    KitKeyValueRow(tStrings.recipientMobileLabel, state.recipient.mobile),
                                    state.recipient.zone.takeIf { it.isNotBlank() }?.let { KitKeyValueRow("Zone", it) },
                                ),
                            )
                        }
                    }
                }
            }

            // 2: Amount, custom charge, quote & submit
            if (state.recipient != null) {
                item {
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                            val minAmt = state.transferConfig?.intra?.minAmount ?: 0L
                            val maxAmt = state.transferConfig?.intra?.maxAmount ?: Long.MAX_VALUE
                            KitTextField(
                                value = state.amountInput,
                                onValueChange = onAmountChange,
                                label = strings.amountLabel,
                                placeholder = "${formatRupees(minAmt)} – ${formatRupees(maxAmt)}",
                                error = state.fieldErrors.amount,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .focusRequester(amountFocus)
                                    .testTag("pg-intra-amount"),
                            )
                            KitTextField(
                                value = state.customChargeInput,
                                onValueChange = onCustomChargeChange,
                                label = tStrings.customChargeLabel,
                                placeholder = tStrings.customChargePlaceholder,
                                error = state.fieldErrors.customCharge,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .focusRequester(chargeFocus)
                                    .testTag("pg-intra-custom-charge"),
                            )
                            val fixedBps = state.transferConfig?.intra?.fixedBasisPoints
                            if (fixedBps != null) {
                                Text(
                                    text = "${tStrings.fixedChargeLabel}: ${fixedBps / 100.0}%",
                                    style = KitTheme.type.small,
                                    color = colors.textMuted,
                                )
                            }
                            KitButton(
                                label = strings.getQuote,
                                onClick = onQuote,
                                loading = state.quoting,
                                variant = KitButtonVariant.Secondary,
                                modifier = Modifier.fillMaxWidth().testTag("pg-intra-quote"),
                            )

                            val quote = state.quote
                            if (quote != null) {
                                KitKeyValueList(
                                    rows = listOf(
                                        KitKeyValueRow(strings.summaryAmount, formatRupees(quote.amount)),
                                        KitKeyValueRow(
                                            "${tStrings.fixedChargeLabel} (${quote.fixedBasisPoints} bps)",
                                            formatRupees(quote.fixedCharge),
                                        ),
                                        KitKeyValueRow(
                                            "${tStrings.customChargeAmountLabel} (${quote.customBasisPoints} bps)",
                                            formatRupees(quote.customCharge),
                                        ),
                                        KitKeyValueRow(tStrings.finalNetAmountLabel, formatRupees(quote.finalAmount)),
                                        KitKeyValueRow(strings.availableBalanceLabel, formatRupees(quote.balance)),
                                    ),
                                    modifier = Modifier.testTag("pg-intra-quote-summary"),
                                )
                                KitButton(
                                    label = tStrings.sendIntraFtAction,
                                    onClick = onSubmit,
                                    loading = state.submitting,
                                    modifier = Modifier.fillMaxWidth().testTag("pg-intra-submit"),
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    state.outcomeDialog?.let { dlg ->
        AgentOutcomeDialog(
            status = dlg.status,
            title = dlg.title,
            message = dlg.message,
            onClose = onDismissOutcome,
            support = SupportDetails(agentCode = agentCode, requestId = dlg.requestId),
        )
    }
}

@Composable
fun PgInterFtScreen(
    state: PgInterFtUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onSearchMobileChange: (String) -> Unit,
    onSearchAgent: () -> Unit,
    onSelectParty: (PgInterParty) -> Unit,
    onSelectMode: (PgInterMode) -> Unit,
    onOriginalTransferIdChange: (String) -> Unit,
    onAmountChange: (String) -> Unit,
    onSubmit: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberPgStrings()
    val tStrings = rememberPgTransferStrings()
    val listState = rememberLazyListState()
    val searchFocus = remember { FocusRequester() }
    val origIdFocus = remember { FocusRequester() }
    val amountFocus = remember { FocusRequester() }

    LaunchedEffect(state.validationErrorTick) {
        if (state.validationErrorTick == 0) return@LaunchedEffect
        val err = state.fieldErrors
        when {
            err.searchMobile != null -> {
                listState.animateScrollToItem(1)
                runCatching { searchFocus.requestFocus() }
            }
            err.originalTransferId != null -> {
                listState.animateScrollToItem(2)
                runCatching { origIdFocus.requestFocus() }
            }
            err.amount != null -> {
                listState.animateScrollToItem(2)
                runCatching { amountFocus.requestFocus() }
            }
        }
    }

    Scaffold(
        containerColor = colors.background,
        topBar = { KitTopAppBar(title = tStrings.interFtTitle, onBack = onBack) },
    ) { padding ->
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("pg-inter-list"),
            contentPadding = PaddingValues(KitTheme.spacing.md),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            // 0: Wallet
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    MaskedBalance(
                        amountPaise = state.walletBalancePaise,
                        onRefresh = {},
                        refreshing = state.walletLoading,
                        label = strings.pgWalletLabel,
                        modifier = Modifier.testTag("pg-inter-wallet"),
                    )
                }
            }

            if (state.loadingInitial && state.transferConfig == null) {
                item { KitSkeletonCard() }
                return@LazyColumn
            }

            // 1: Mapped agents & mobile search
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        Text(text = tStrings.searchAgentByMobile, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                            verticalAlignment = Alignment.Bottom,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            KitTextField(
                                value = state.searchMobileInput,
                                onValueChange = onSearchMobileChange,
                                label = tStrings.senderMobileLabel,
                                placeholder = strings.customerMobilePlaceholder,
                                error = state.fieldErrors.searchMobile,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier
                                    .weight(1f)
                                    .focusRequester(searchFocus)
                                    .testTag("pg-inter-search-mobile"),
                            )
                            KitButton(
                                label = strings.lookupCustomer,
                                onClick = onSearchAgent,
                                loading = state.searchingAgent,
                                size = KitButtonSize.Sm,
                                modifier = Modifier.testTag("pg-inter-search-button"),
                            )
                        }
                        if (state.mappedAgents.isNotEmpty()) {
                            Text(text = tStrings.mappedAgentsTitle, style = KitTheme.type.small, color = colors.textPrimary)
                            state.mappedAgents.forEach { party ->
                                val isSelected = state.selectedParty?.id == party.id
                                KitCard(modifier = Modifier.fillMaxWidth()) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = party.name,
                                                style = KitTheme.type.body.copy(fontWeight = FontWeight.SemiBold),
                                                color = colors.textPrimary,
                                            )
                                            Text(
                                                text = "${party.mobile} · ${party.zone}",
                                                style = KitTheme.type.small,
                                                color = colors.textMuted,
                                            )
                                            party.balancePaise?.let { bal ->
                                                Text(
                                                    text = "${strings.pgWalletLabel}: ${formatRupees(bal)}",
                                                    style = KitTheme.type.small,
                                                    color = colors.textMuted,
                                                )
                                            }
                                        }
                                        Column(
                                            horizontalAlignment = Alignment.End,
                                            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                                        ) {
                                            KitStatusPill(
                                                label = if (party.relationship == "parent") tStrings.relationshipParent else tStrings.relationshipSubAgent,
                                                status = KitStatus.Info,
                                            )
                                            KitButton(
                                                label = if (isSelected) strings.done else strings.continueLabel,
                                                onClick = { onSelectParty(party) },
                                                variant = if (isSelected) KitButtonVariant.Primary else KitButtonVariant.Secondary,
                                                size = KitButtonSize.Sm,
                                                modifier = Modifier.testTag("pg-inter-select-${party.id}"),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 2: Transfer form
            item {
                val party = state.selectedParty
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        if (party != null) {
                            KitKeyValueList(
                                rows = listOfNotNull(
                                    KitKeyValueRow(strings.holderNameLabel, party.name),
                                    party.mobile.takeIf { it.isNotBlank() }?.let { KitKeyValueRow(tStrings.senderMobileLabel, it) },
                                    party.balancePaise?.let { KitKeyValueRow(strings.pgWalletLabel, formatRupees(it)) },
                                ),
                            )
                        } else if (state.fieldErrors.counterparty != null) {
                            Text(
                                text = state.fieldErrors.counterparty,
                                style = KitTheme.type.small,
                                color = colors.error,
                            )
                        }

                        val availableModes = if (party?.relationship == "parent") {
                            listOf(PgInterMode.PUSH, PgInterMode.PULL)
                        } else {
                            listOf(PgInterMode.PUSH, PgInterMode.PULL, PgInterMode.PULL_ANY)
                        }
                        KitSegmentedTabs(
                            tabs = availableModes,
                            selected = state.mode,
                            onSelect = onSelectMode,
                            tabLabel = { mode ->
                                when (mode) {
                                    PgInterMode.PUSH -> tStrings.modePush
                                    PgInterMode.PULL -> tStrings.modePull
                                    PgInterMode.PULL_ANY -> tStrings.modePullAny
                                }
                            },
                        )

                        if (state.mode == PgInterMode.PULL) {
                            KitTextField(
                                value = state.originalTransferIdInput,
                                onValueChange = onOriginalTransferIdChange,
                                label = tStrings.originalTransferIdLabel,
                                error = state.fieldErrors.originalTransferId,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .focusRequester(origIdFocus)
                                    .testTag("pg-inter-original-id"),
                            )
                        }

                        val minAmt = state.transferConfig?.inter?.minAmount ?: 0L
                        val maxCap = state.effectiveMaxCapPaise()
                        if (maxCap < Long.MAX_VALUE) {
                            Text(
                                text = "${tStrings.maxCapLabel}: ${formatRupees(maxCap)}",
                                style = KitTheme.type.small,
                                color = colors.textMuted,
                                modifier = Modifier.testTag("pg-inter-cap-label"),
                            )
                        }

                        KitTextField(
                            value = state.amountInput,
                            onValueChange = onAmountChange,
                            label = strings.amountLabel,
                            placeholder = if (maxCap < Long.MAX_VALUE) "${formatRupees(minAmt)} – ${formatRupees(maxCap)}" else formatRupees(minAmt),
                            error = state.fieldErrors.amount,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier
                                .fillMaxWidth()
                                .focusRequester(amountFocus)
                                .testTag("pg-inter-amount"),
                        )

                        KitButton(
                            label = tStrings.submitInterFtAction,
                            onClick = onSubmit,
                            loading = state.submitting,
                            modifier = Modifier.fillMaxWidth().testTag("pg-inter-submit"),
                        )
                    }
                }
            }
        }
    }

    state.outcomeDialog?.let { dlg ->
        AgentOutcomeDialog(
            status = dlg.status,
            title = dlg.title,
            message = dlg.message,
            onClose = onDismissOutcome,
            support = SupportDetails(agentCode = agentCode, requestId = dlg.requestId),
        )
    }
}
