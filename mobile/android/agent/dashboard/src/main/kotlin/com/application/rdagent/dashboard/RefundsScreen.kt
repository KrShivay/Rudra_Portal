package com.application.rdagent.dashboard

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Info
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppGetRefundResponse
import com.application.rdagent.common.api.generated.AppGetRefundResponseService
import com.application.rdagent.common.api.generated.AppGetRefundResponseStatus
import com.application.rdagent.common.api.generated.AppListRefundsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListRefundsResponseItemsItemService
import com.application.rdagent.common.api.generated.AppListRefundsResponseItemsItemStatus
import com.application.rdagent.common.ui.formatRupees
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.launch

@Composable
fun DashboardRefundsRoute(host: AgentHost) {
    val vm = remember(host) { RefundsViewModel(host) }
    val state by vm.state.collectAsState()
    val scope = rememberCoroutineScope()

    LaunchedEffect(vm) { vm.load(resetCursor = true) }

    RefundsScreen(
        state = state,
        onBack = host.navigator::back,
        onRetry = { scope.launch { vm.load(resetCursor = false) } },
        onSelectPeriod = { period -> scope.launch { vm.selectPeriod(period) } },
        onApplyCustomDates = { from, to -> scope.launch { vm.applyCustomRange(from, to) } },
        onSelectService = { svc -> scope.launch { vm.selectService(svc) } },
        onSelectStatus = { st -> scope.launch { vm.selectStatus(st) } },
        onPreviousPage = { scope.launch { vm.previousPage() } },
        onNextPage = { scope.launch { vm.nextPage() } },
        onOpenDetail = { id -> scope.launch { vm.openDetail(id) } },
        onCloseDetail = vm::closeDetail,
        onOpenTransaction = { detail ->
            vm.closeDetail()
            host.navigator.openService(DashboardModule.id, DashboardRoutes.receipt(detail.originalTransaction.id))
        },
        onOpenSupport = { detail ->
            vm.closeDetail()
            host.navigator.openSupport(service = detail.service.name.lowercase(), reference = detail.id)
        },
    )
}

private fun refundStatusTone(status: AppListRefundsResponseItemsItemStatus): KitStatus = when (status) {
    AppListRefundsResponseItemsItemStatus.REFUNDED,
    AppListRefundsResponseItemsItemStatus.RELEASED,
    -> KitStatus.Success
    AppListRefundsResponseItemsItemStatus.PENDING -> KitStatus.Pending
    AppListRefundsResponseItemsItemStatus.REVERSED -> KitStatus.Failed
}

private fun refundDetailStatusTone(status: AppGetRefundResponseStatus): KitStatus = when (status) {
    AppGetRefundResponseStatus.REFUNDED,
    AppGetRefundResponseStatus.RELEASED,
    -> KitStatus.Success
    AppGetRefundResponseStatus.PENDING -> KitStatus.Pending
    AppGetRefundResponseStatus.REVERSED -> KitStatus.Failed
}

private fun refundStatusLabel(status: AppListRefundsResponseItemsItemStatus, strings: RefundsMessageSet): String = when (status) {
    AppListRefundsResponseItemsItemStatus.PENDING -> strings.statusPending
    AppListRefundsResponseItemsItemStatus.REFUNDED -> strings.statusRefunded
    AppListRefundsResponseItemsItemStatus.REVERSED -> strings.statusReversed
    AppListRefundsResponseItemsItemStatus.RELEASED -> strings.statusReleased
}

private fun refundDetailStatusLabel(status: AppGetRefundResponseStatus, strings: RefundsMessageSet): String = when (status) {
    AppGetRefundResponseStatus.PENDING -> strings.statusPending
    AppGetRefundResponseStatus.REFUNDED -> strings.statusRefunded
    AppGetRefundResponseStatus.REVERSED -> strings.statusReversed
    AppGetRefundResponseStatus.RELEASED -> strings.statusReleased
}

@Composable
fun RefundsScreen(
    state: RefundsUiState,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onSelectPeriod: (RefundPeriod) -> Unit,
    onApplyCustomDates: (String, String) -> Unit,
    onSelectService: (AppListRefundsResponseItemsItemService?) -> Unit,
    onSelectStatus: (AppListRefundsResponseItemsItemStatus?) -> Unit,
    onPreviousPage: () -> Unit,
    onNextPage: () -> Unit,
    onOpenDetail: (String) -> Unit,
    onCloseDetail: () -> Unit,
    onOpenTransaction: (AppGetRefundResponse) -> Unit,
    onOpenSupport: (AppGetRefundResponse) -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val strings = rememberRefundsStrings()
    var fromDraft by remember(state.customRange.from) { mutableStateOf(state.customRange.from) }
    var toDraft by remember(state.customRange.to) { mutableStateOf(state.customRange.to) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("refunds-screen"),
    ) {
        KitTopAppBar(
            title = strings.title,
            onBack = onBack,
            backContentDescription = strings.backLabel,
        )
        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .testTag("refunds-list"),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            item(key = "refunds-filters") {
                KitCard(modifier = Modifier.fillMaxWidth().testTag("refunds-filters-card")) {
                    Text(
                        text = strings.filtersTitle,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                    KitSegmentedTabs(
                        tabs = RefundPeriod.entries,
                        selected = state.period,
                        onSelect = onSelectPeriod,
                        tabLabel = { period ->
                            when (period) {
                                RefundPeriod.LAST_7 -> strings.periodLast7
                                RefundPeriod.TODAY -> strings.periodToday
                                RefundPeriod.CUSTOM -> strings.periodCustom
                            }
                        },
                        tabTestTag = { period -> "refunds-period-${period.name.lowercase()}" },
                        modifier = Modifier.fillMaxWidth().testTag("refunds-range"),
                    )
                    if (state.period == RefundPeriod.CUSTOM) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(spacing.sm),
                        ) {
                            KitTextField(
                                value = fromDraft,
                                onValueChange = { fromDraft = it },
                                label = strings.fromDateLabel,
                                placeholder = "YYYY-MM-DD",
                                singleLine = true,
                                error = state.rangeError,
                                modifier = Modifier.weight(1f).testTag("refunds-from"),
                            )
                            KitTextField(
                                value = toDraft,
                                onValueChange = { toDraft = it },
                                label = strings.toDateLabel,
                                placeholder = "YYYY-MM-DD",
                                singleLine = true,
                                error = state.rangeError,
                                modifier = Modifier.weight(1f).testTag("refunds-to"),
                            )
                        }
                        state.rangeError?.let { err ->
                            KitAlertBanner(severity = KitAlertSeverity.Error, message = err)
                        }
                        KitButton(
                            label = strings.applyDatesLabel,
                            onClick = { onApplyCustomDates(fromDraft, toDraft) },
                            variant = KitButtonVariant.Outline,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("refunds-apply-dates"),
                        )
                    }
                    KitDivider()
                    Text(
                        text = strings.serviceLabel,
                        style = KitTheme.type.caption,
                        color = colors.textSecondary,
                    )
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(spacing.xs)) {
                        item(key = "svc-all") {
                            KitButton(
                                label = strings.allServicesLabel,
                                onClick = { onSelectService(null) },
                                variant = if (state.serviceFilter == null) KitButtonVariant.Primary else KitButtonVariant.Outline,
                                modifier = Modifier.heightIn(min = 48.dp).testTag("refunds-service-all"),
                            )
                        }
                        items(state.entitledServices, key = { "svc-${it.name}" }) { svc ->
                            KitButton(
                                label = DashboardServiceLabels.label(svc.apiCode()),
                                onClick = { onSelectService(svc) },
                                variant = if (state.serviceFilter == svc) KitButtonVariant.Primary else KitButtonVariant.Outline,
                                modifier = Modifier.heightIn(min = 48.dp).testTag("refunds-service-${svc.apiCode()}"),
                            )
                        }
                    }
                    Text(
                        text = strings.statusLabel,
                        style = KitTheme.type.caption,
                        color = colors.textSecondary,
                    )
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(spacing.xs)) {
                        item(key = "st-all") {
                            KitButton(
                                label = strings.allStatusesLabel,
                                onClick = { onSelectStatus(null) },
                                variant = if (state.statusFilter == null) KitButtonVariant.Primary else KitButtonVariant.Outline,
                                modifier = Modifier.heightIn(min = 48.dp).testTag("refunds-status-all"),
                            )
                        }
                        items(AppListRefundsResponseItemsItemStatus.entries, key = { "st-${it.name}" }) { st ->
                            KitButton(
                                label = refundStatusLabel(st, strings),
                                onClick = { onSelectStatus(st) },
                                variant = if (state.statusFilter == st) KitButtonVariant.Primary else KitButtonVariant.Outline,
                                modifier = Modifier.heightIn(min = 48.dp).testTag("refunds-status-${st.apiCode()}"),
                            )
                        }
                    }
                }
            }

            when {
                state.loading && !state.loaded -> {
                    item(key = "refunds-loading") {
                        Column(
                            modifier = Modifier.fillMaxWidth().testTag("refunds-loading"),
                            verticalArrangement = Arrangement.spacedBy(spacing.md),
                        ) {
                            repeat(2) { KitSkeletonCard() }
                        }
                    }
                }
                state.error != null -> {
                    item(key = "refunds-error") {
                        KitErrorState(
                            title = strings.unavailableTitle,
                            message = state.error.message,
                            retryLabel = strings.retryLabel,
                            onRetry = onRetry,
                            modifier = Modifier.testTag("refunds-error"),
                        )
                    }
                }
                state.items.isEmpty() -> {
                    item(key = "refunds-empty") {
                        KitEmptyState(
                            title = strings.emptyTitle,
                            description = strings.emptyDescription,
                            icon = Icons.Filled.Info,
                            modifier = Modifier.testTag("refunds-empty"),
                        )
                    }
                }
                else -> {
                    items(state.items, key = { "refund-${it.id}" }) { item ->
                        RefundRowCard(
                            item = item,
                            strings = strings,
                            onOpenDetail = { onOpenDetail(item.id) },
                        )
                    }
                    if (state.hasPreviousPage || state.hasNextPage) {
                        item(key = "refunds-pagination") {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("refunds-pagination"),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                KitButton(
                                    label = strings.previousLabel,
                                    onClick = onPreviousPage,
                                    variant = KitButtonVariant.Outline,
                                    enabled = state.hasPreviousPage && !state.loading,
                                    modifier = Modifier.heightIn(min = 48.dp).testTag("refunds-prev-page"),
                                )
                                Text(
                                    text = strings.pageFormat.format(state.pageNumber),
                                    style = KitTheme.type.bodyMedium,
                                    color = colors.textSecondary,
                                )
                                KitButton(
                                    label = strings.nextLabel,
                                    onClick = onNextPage,
                                    variant = KitButtonVariant.Outline,
                                    enabled = state.hasNextPage && !state.loading,
                                    modifier = Modifier.heightIn(min = 48.dp).testTag("refunds-next-page"),
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (state.selectedRefundId != null) {
        KitModalDialog(
            title = strings.detailsTitle,
            onDismissRequest = onCloseDetail,
            confirmLabel = strings.closeLabel,
            onConfirm = onCloseDetail,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("refund-details"),
                verticalArrangement = Arrangement.spacedBy(spacing.md),
            ) {
                when {
                    state.detailError != null -> {
                        KitErrorState(
                            title = strings.detailsUnavailableTitle,
                            message = state.detailError.message,
                            retryLabel = strings.retryLabel,
                            onRetry = { onOpenDetail(state.selectedRefundId) },
                            modifier = Modifier.testTag("refund-details-error"),
                        )
                    }
                    state.detailLoading || state.detail == null -> {
                        KitSkeletonCard()
                    }
                    else -> {
                        val detail = state.detail
                        val summary = when (detail.status) {
                            AppGetRefundResponseStatus.RELEASED -> strings.releasedSummary
                            AppGetRefundResponseStatus.PENDING -> strings.pendingSummary
                            AppGetRefundResponseStatus.REFUNDED,
                            AppGetRefundResponseStatus.REVERSED,
                            -> strings.refundedSummary
                        }
                        KitStatusPill(
                            status = refundDetailStatusTone(detail.status),
                            label = refundDetailStatusLabel(detail.status, strings),
                        )
                        Text(
                            text = summary,
                            style = KitTheme.type.small,
                            color = colors.textSecondary,
                        )
                        KitKeyValueList(
                            rows = listOf(
                                KitKeyValueRow(strings.serviceLabel, DashboardServiceLabels.label(detail.service.name.lowercase())),
                                KitKeyValueRow(
                                    if (detail.status == AppGetRefundResponseStatus.RELEASED) strings.releasedAmountLabel else strings.refundAmountLabel,
                                    formatRupees(detail.amount),
                                ),
                                KitKeyValueRow(strings.reasonLabel, detail.reason),
                                KitKeyValueRow(strings.refundReferenceLabel, detail.refundReference ?: "—"),
                                KitKeyValueRow(
                                    if (detail.status == AppGetRefundResponseStatus.RELEASED) strings.releasedAtLabel else strings.creditedAtLabel,
                                    detail.creditedAt?.let { formatIstDateTimeSafe(it) } ?: "—",
                                ),
                            ),
                        )
                        KitDivider()
                        Text(
                            text = strings.originalTransactionTitle,
                            style = KitTheme.type.sectionTitle,
                            color = colors.textPrimary,
                            modifier = Modifier.semantics { heading() },
                        )
                        KitKeyValueList(
                            rows = listOf(
                                KitKeyValueRow(strings.transactionIdLabel, detail.originalTransaction.id),
                                KitKeyValueRow(strings.amountLabel, formatRupees(detail.originalTransaction.amount)),
                                KitKeyValueRow(strings.statusLabel, detail.originalTransaction.state.name.lowercase().replaceFirstChar { it.uppercaseChar() }),
                                KitKeyValueRow(strings.dateLabel, formatIstDateTimeSafe(detail.originalTransaction.createdAt)),
                            ),
                        )
                        KitButton(
                            label = strings.openTransactionLabel,
                            onClick = { onOpenTransaction(detail) },
                            variant = KitButtonVariant.Outline,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("refunds-transaction"),
                        )
                        KitButton(
                            label = strings.getHelpLabel,
                            onClick = { onOpenSupport(detail) },
                            variant = KitButtonVariant.Outline,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("refunds-support"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun RefundRowCard(
    item: AppListRefundsResponseItemsItem,
    strings: RefundsMessageSet,
    onOpenDetail: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    KitCard(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpenDetail)
            .testTag("refunds-row-${item.id}"),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(spacing.xs)) {
                Text(
                    text = DashboardServiceLabels.label(item.service.apiCode()),
                    style = KitTheme.type.bodyMedium,
                    color = colors.textPrimary,
                )
                Text(
                    text = formatIstDateTimeSafe(item.requestedAt),
                    style = KitTheme.type.caption,
                    color = colors.textSecondary,
                )
            }
            KitStatusPill(
                status = refundStatusTone(item.status),
                label = refundStatusLabel(item.status, strings),
            )
        }
        KitDivider()
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = formatRupees(item.amount),
                style = KitTheme.type.numeric,
                color = colors.textPrimary,
            )
            KitButton(
                label = strings.detailsLabel,
                onClick = onOpenDetail,
                variant = KitButtonVariant.Outline,
                modifier = Modifier.heightIn(min = 48.dp).testTag("refunds-details-${item.id}"),
            )
        }
    }
}
