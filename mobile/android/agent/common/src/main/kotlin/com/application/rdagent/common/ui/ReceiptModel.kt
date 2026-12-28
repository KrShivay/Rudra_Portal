package com.application.rdagent.common.ui

import dev.rd.kit.ui.components.KitStatus

enum class ReceiptStatus {
    SUCCESS,
    PENDING,
    FAILED,
}

enum class ReceiptAudience {
    Customer,
    Agent,
}

data class ReceiptRow(
    val labelKey: String,
    val label: String,
    val value: String,
    val audience: ReceiptAudience = ReceiptAudience.Customer,
    /** Set when the row is the agent's own wallet balance: hidden on screen until the agent reveals it. */
    val walletBalancePaise: Long? = null,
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

private val ZERO_RUPEE_PATTERN = Regex("^-?₹?\\s*0+(?:\\.0+)?$")

private fun isZeroFeeOrChargeRow(row: ReceiptRow): Boolean {
    val key = row.labelKey.lowercase()
    val isFeeKey = key.contains("fee") || key.contains("charge")
    if (!isFeeKey) return false
    val normalized = row.value.trim().replace(",", "")
    return ZERO_RUPEE_PATTERN.matches(normalized)
}

/**
 * Returns rows safe to display on a receipt.
 * Standing rule: never display Aadhaar or PID fields on receipts or reports.
 * Also omits zero-value fee/charge rows.
 */
fun ReceiptModel.visibleRows(): List<ReceiptRow> = rows.filterNot { row ->
    val key = row.labelKey.lowercase()
    key.contains("aadhaar") || key.contains("pid") || isZeroFeeOrChargeRow(row)
}

/** Returns customer-safe rows for on-screen customer section, Share, and Print. */
fun ReceiptModel.customerRows(): List<ReceiptRow> =
    visibleRows().filter { it.audience == ReceiptAudience.Customer }

/** Returns agent-only rows (e.g. commission, wallet credit, agent balance) for on-screen display only. */
fun ReceiptModel.agentRows(): List<ReceiptRow> =
    visibleRows().filter { it.audience == ReceiptAudience.Agent }

/** Returns [ReceiptModel.reference] unless it is blank or duplicates a customer row's value. */
fun ReceiptModel.displayReference(): String? {
    val ref = reference?.trim()?.takeIf { it.isNotEmpty() } ?: return null
    val duplicate = customerRows().any { it.value.trim() == ref }
    return if (duplicate) null else ref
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
