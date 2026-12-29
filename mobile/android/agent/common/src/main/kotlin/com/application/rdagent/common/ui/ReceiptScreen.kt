package com.application.rdagent.common.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.theme.KitTheme

/**
 * Displays a transaction receipt using kit components.
 *
 * Filters out any row whose [ReceiptRow.labelKey] contains `aadhaar` or `pid`
 * (case-insensitive) and renders the backend [ReceiptModel.message] verbatim.
 */
@Composable
fun ReceiptScreen(
    receipt: ReceiptModel,
    onShare: () -> Unit,
    onDone: () -> Unit,
    modifier: Modifier = Modifier,
    onPrint: (() -> Unit)? = null,
    onInvoice: (() -> Unit)? = null,
    strings: AgentMessageSet = rememberAgentStrings(),
    statusLabel: String = receipt.status.defaultLabel(strings),
    shareLabel: String = strings.receiptShare,
    printLabel: String = strings.receiptPrint,
    invoiceLabel: String = strings.receiptInvoice,
    doneLabel: String = strings.receiptDone,
    referenceLabel: String = strings.receiptReferenceLabel,
    timeLabel: String = strings.receiptOccurredLabel,
    onNewTransaction: (() -> Unit)? = null,
    onRaiseComplaint: (() -> Unit)? = null,
    raiseComplaintLabel: String = strings.raiseComplaint,
) {
    val context = LocalContext.current
    val handlePrint = onPrint ?: {
        printReceipt(context, receipt, strings = strings)
        Unit
    }
    val colors = KitTheme.colors
    val displayRows = buildList {
        receipt.customerRows().forEach { row ->
            add(row.toStyledKeyValueRow())
        }
        receipt.displayReference()?.let { ref ->
            add(
                KitKeyValueRow(
                    label = referenceLabel,
                    value = ref,
                    isMono = true,
                    fullWidthValue = ref.length > 20,
                ),
            )
        }
        add(KitKeyValueRow(label = timeLabel, value = formatIstDateTime(receipt.occurredAtMillis)))
    }
    val (balanceRows, agentOtherRows) = receipt.agentRows().partition { it.walletBalancePaise != null }
    val agentDisplayRows = agentOtherRows.map { row ->
        row.toStyledKeyValueRow()
    }
    val startNext = onNewTransaction?.takeUnless { receipt.status == ReceiptStatus.PENDING }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(KitTheme.spacing.lg)
            .testTag("receipt-screen"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.lg),
    ) {
        KitCard(modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = receipt.title,
                    style = KitTheme.type.sectionTitle,
                    color = colors.textPrimary,
                    modifier = Modifier
                        .weight(1f)
                        .semantics { heading() },
                )
                KitStatusPill(
                    status = receipt.status.toKitStatus(),
                    label = statusLabel,
                )
            }

            if (receipt.amountPaise != null) {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xxs)) {
                    Text(
                        text = formatRupees(receipt.amountPaise),
                        style = KitTheme.type.numeric,
                        color = colors.textPrimary,
                        modifier = Modifier.testTag("receipt-amount"),
                    )
                    val words = rememberAmountInWords(receipt.amountPaise)
                    if (words.isNotEmpty()) {
                        Text(
                            text = words,
                            style = KitTheme.type.caption,
                            color = colors.textSecondary,
                        )
                    }
                }
            }

            KitDivider()

            KitKeyValueList(
                rows = displayRows,
                modifier = Modifier.testTag("receipt-rows"),
            )

            if (agentDisplayRows.isNotEmpty() || balanceRows.isNotEmpty()) {
                KitDivider()
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("receipt-agent-section"),
                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                ) {
                    Text(
                        text = strings.receiptAgentOnlyHeading,
                        style = KitTheme.type.caption,
                        color = colors.textSecondary,
                        modifier = Modifier.testTag("receipt-agent-section-title"),
                    )
                    KitKeyValueList(
                        rows = agentDisplayRows,
                        modifier = Modifier.testTag("receipt-agent-rows"),
                    )
                    balanceRows.forEach { row ->
                        WalletBalanceRow(
                            label = row.label,
                            amountPaise = row.walletBalancePaise,
                            modifier = Modifier.testTag("receipt-wallet-balance"),
                        )
                    }
                }
            }

            if (!receipt.message.isNullOrBlank()) {
                KitDivider()
                Text(
                    text = receipt.message,
                    style = KitTheme.type.small,
                    color = colors.textSecondary,
                    modifier = Modifier
                        .testTag("receipt-message")
                        .semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                KitButton(
                    label = shareLabel,
                    onClick = onShare,
                    variant = KitButtonVariant.Outline,
                    leadingIcon = Icons.Filled.Share,
                    modifier = Modifier
                        .weight(1f)
                        .semantics { contentDescription = shareLabel }
                        .testTag("receipt-share"),
                )
                KitButton(
                    label = printLabel,
                    onClick = handlePrint,
                    variant = KitButtonVariant.Outline,
                    modifier = Modifier
                        .weight(1f)
                        .semantics { contentDescription = printLabel }
                        .testTag("receipt-print"),
                )
                if (onInvoice != null) {
                    KitButton(
                        label = invoiceLabel,
                        onClick = onInvoice,
                        variant = KitButtonVariant.Outline,
                        leadingIcon = Icons.AutoMirrored.Filled.List,
                        modifier = Modifier
                            .weight(1f)
                            .semantics { contentDescription = invoiceLabel }
                            .testTag("receipt-invoice"),
                    )
                }
            }
            if (onRaiseComplaint != null) {
                KitButton(
                    label = raiseComplaintLabel,
                    onClick = onRaiseComplaint,
                    variant = KitButtonVariant.Outline,
                    modifier = Modifier
                        .fillMaxWidth()
                        .semantics { contentDescription = raiseComplaintLabel }
                        .testTag("receipt-raise-complaint"),
                )
            }
            KitButton(
                label = if (startNext != null) strings.newTransaction else doneLabel,
                onClick = startNext ?: onDone,
                variant = KitButtonVariant.Primary,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("receipt-done"),
            )
        }
    }
}

private val identifierWords = setOf("id", "ref", "reference", "utr")
private val totalKeys = setOf("total", "payable", "final_amount")

/** Styles by the row key, not by the label: labels are translated and may contain these letters by chance. */
internal fun ReceiptRow.toStyledKeyValueRow(): KitKeyValueRow {
    val words = labelKey.split('_').flatMap { it.split(Regex("(?=[A-Z])")) }.map(String::lowercase)
    val isIdentifier = words.any { it in identifierWords }
    return KitKeyValueRow(
        label = label,
        value = value,
        isMono = isIdentifier,
        isAmount = value.trimStart().startsWith("₹"),
        isTotal = labelKey in totalKeys,
        fullWidthValue = isIdentifier && value.length > 20,
    )
}
