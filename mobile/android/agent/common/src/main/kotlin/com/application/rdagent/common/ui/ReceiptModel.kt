package com.application.rdagent.common.ui

import dev.rd.kit.ui.components.KitStatus

enum class ReceiptStatus {
    SUCCESS,
    PENDING,
    FAILED,
}

data class ReceiptRow(
    val labelKey: String,
    val label: String,
    val value: String,
)

data class ReceiptModel(
    val title: String,
    val status: ReceiptStatus,
    val amountPaise: Long?,
    val rows: List<ReceiptRow>,
    val reference: String?,
    val occurredAtMillis: Long,
    val message: String?,
)

/**
 * Returns rows safe to display or share on a receipt.
 * Standing rule: never display Aadhaar or PID fields on receipts or reports.
 */
fun ReceiptModel.visibleRows(): List<ReceiptRow> = rows.filterNot { row ->
    val key = row.labelKey.lowercase()
    key.contains("aadhaar") || key.contains("pid")
}

internal fun ReceiptStatus.toKitStatus(): KitStatus = when (this) {
    ReceiptStatus.SUCCESS -> KitStatus.Success
    ReceiptStatus.PENDING -> KitStatus.Pending
    ReceiptStatus.FAILED -> KitStatus.Failed
}

internal fun ReceiptStatus.defaultLabel(strings: AgentMessageSet = AgentStrings.forLocale()): String = when (this) {
    ReceiptStatus.SUCCESS -> strings.statusSuccess
    ReceiptStatus.PENDING -> strings.statusPending
    ReceiptStatus.FAILED -> strings.statusFailed
}
