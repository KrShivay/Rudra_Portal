package com.application.rdagent.common.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.theme.KitTheme

data class ReportRow(
    val id: String,
    val title: String,
    val subtitle: String,
    val amountPaise: Long?,
    val status: ReceiptStatus,
    val occurredAtMillis: Long,
    val reference: String?,
    val fields: List<KitKeyValueRow> = emptyList(),
    val statusLabel: String = status.defaultLabel(),
)

/**
 * Scrollable report list supporting skeleton initial load, empty state, error with retry,
 * IST timestamps, optional Invoice action, and cursor pagination.
 *
 * Set [refreshing] during first-page reloads. If the caller clears rows while refreshing,
 * supply a [filterKey] identifying the applied filters to keep the last rows for those filters.
 */
@Composable
fun ReportList(
    rows: List<ReportRow>,
    loading: Boolean,
    error: String?,
    endReached: Boolean,
    onRetry: () -> Unit,
    onLoadMore: () -> Unit,
    onRowClick: (ReportRow) -> Unit,
    onInvoice: ((ReportRow) -> Unit)? = null,
    modifier: Modifier = Modifier,
    emptyTitle: String = rememberAgentStrings().reportEmptyTitle,
    emptyDescription: String? = rememberAgentStrings().reportEmptyDescription,
    errorTitle: String = rememberAgentStrings().reportErrorTitle,
    retryLabel: String = rememberAgentStrings().reportRetry,
    loadMoreLabel: String = rememberAgentStrings().reportLoadMore,
    invoiceLabel: String = rememberAgentStrings().reportInvoice,
    emptyAction: (@Composable () -> Unit)? = null,
    refreshing: Boolean = false,
    filterKey: Any? = null,
) {
    val agentStrings = rememberAgentStrings()
    var previousRows by remember(filterKey) { mutableStateOf(emptyList<ReportRow>()) }
    if (filterKey != null && (rows.isNotEmpty() || (!loading && !refreshing))) {
        SideEffect { previousRows = rows }
    }
    val displayRows = if (refreshing && rows.isEmpty() && filterKey != null) previousRows else rows

    when {
        (loading || refreshing) && displayRows.isEmpty() -> {
            Column(
                modifier = modifier
                    .fillMaxWidth()
                    .padding(KitTheme.spacing.lg)
                    .testTag("report-skeleton"),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
            ) {
                repeat(3) {
                    KitSkeletonCard()
                }
            }
        }
        error != null && displayRows.isEmpty() -> {
            KitErrorState(
                title = errorTitle,
                message = error,
                retryLabel = retryLabel,
                onRetry = onRetry,
                modifier = modifier
                    .padding(KitTheme.spacing.lg)
                    .testTag("report-error"),
            )
        }
        displayRows.isEmpty() -> {
            KitEmptyState(
                title = emptyTitle,
                description = emptyDescription,
                action = emptyAction,
                icon = Icons.AutoMirrored.Filled.List,
                modifier = modifier.testTag("report-empty"),
            )
        }
        else -> {
            Column(modifier = modifier.fillMaxWidth().testTag("report-list")) {
                if (refreshing) {
                    LinearProgressIndicator(
                        modifier = Modifier.fillMaxWidth().testTag("report-refresh"),
                        color = KitTheme.colors.primary,
                        trackColor = KitTheme.colors.surfaceSubtle,
                    )
                }
                LazyColumn(
                    modifier = Modifier.fillMaxWidth(),
                    contentPadding = PaddingValues(KitTheme.spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                ) {
                    items(items = displayRows, key = { it.id }) { row ->
                        ReportRowCard(
                            row = row,
                            invoiceLabel = invoiceLabel,
                            onRowClick = { onRowClick(row) },
                            onInvoice = onInvoice?.let { handler -> { handler(row) } },
                        )
                    }

                    item(key = "report-footer") {
                        when {
                            error != null -> {
                                KitErrorState(
                                    title = errorTitle,
                                    message = error,
                                    retryLabel = retryLabel,
                                    onRetry = onRetry,
                                    modifier = Modifier.testTag("report-footer-error"),
                                )
                            }
                            !endReached && !refreshing -> {
                                KitButton(
                                    label = loadMoreLabel,
                                    onClick = onLoadMore,
                                    loading = loading,
                                    busyLabel = agentStrings.reportLoadingMore,
                                    variant = KitButtonVariant.Outline,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("report-load-more"),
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
private fun ReportRowCard(
    row: ReportRow,
    invoiceLabel: String,
    onRowClick: () -> Unit,
    onInvoice: (() -> Unit)?,
) {
    val colors = KitTheme.colors
    val strings = rememberAgentStrings()
    KitCard(
        onClick = onRowClick,
        modifier = Modifier.testTag("report-row-${row.id}"),
    ) {
        Text(
            text = formatIstDateTime(row.occurredAtMillis),
            style = KitTheme.type.caption,
            color = colors.textSecondary,
            modifier = Modifier.testTag("report-time"),
        )
        Text(
            text = row.title,
            style = KitTheme.type.bodyMedium,
            color = colors.textPrimary,
            modifier = Modifier.testTag("report-counterparty"),
        )
        if (row.amountPaise != null) {
            Text(
                text = formatRupees(row.amountPaise),
                style = KitTheme.type.bodyMedium,
                color = colors.textPrimary,
            )
        }
        KitStatusPill(
            status = row.status.toKitStatus(),
            label = row.statusLabel,
        )
        if (row.subtitle.isNotBlank()) {
            Text(
                text = row.subtitle,
                style = KitTheme.type.small,
                color = colors.textSecondary,
            )
        }
        KitKeyValueList(
            rows = buildList {
                addAll(row.fields)
                row.reference?.takeIf { it.isNotBlank() }?.let {
                    add(KitKeyValueRow(strings.receiptReferenceLabel, it))
                }
                if (row.id.isNotBlank() && row.id != row.reference) {
                    add(KitKeyValueRow(strings.reportTransactionId, row.id))
                }
            },
        )

        if (onInvoice != null) {
            KitDivider()
            KitButton(
                label = invoiceLabel,
                onClick = onInvoice,
                variant = KitButtonVariant.Text,
                size = KitButtonSize.Sm,
                modifier = Modifier.testTag("report-invoice-${row.id}"),
            )
        }
    }
}
