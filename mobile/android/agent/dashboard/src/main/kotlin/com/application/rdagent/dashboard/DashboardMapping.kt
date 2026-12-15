package com.application.rdagent.dashboard

import com.application.rdagent.common.api.generated.AppGetTransactionResponse
import com.application.rdagent.common.api.generated.AppGetTransactionResponseAepsReceiptKind
import com.application.rdagent.common.api.generated.AppGetTransactionResponseDmtReceiptKind
import com.application.rdagent.common.api.generated.AppGetTransactionResponseDmtReceiptMode
import com.application.rdagent.common.api.generated.AppGetTransactionResponseReceiptKind
import com.application.rdagent.common.api.generated.AppGetTransactionResponseService
import com.application.rdagent.common.api.generated.AppGetTransactionResponseSettlementReceiptKind
import com.application.rdagent.common.api.generated.AppGetTransactionResponseSettlementReceiptMode
import com.application.rdagent.common.api.generated.AppGetTransactionResponseState
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItem
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItemKind
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItemMode
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItemService
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItemState
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItemService
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItemState
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReceiptRow
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.ReportRow
import com.application.rdagent.common.ui.formatIstDateTime
import com.application.rdagent.common.ui.formatRupees
import dev.rd.kit.ui.components.KitKeyValueRow
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.util.Locale
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

val IST_ZONE: ZoneId = ZoneId.of("Asia/Kolkata")
private val DATE_FORMAT: DateTimeFormatter = DateTimeFormatter.ISO_LOCAL_DATE
private val IST_TIME_FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm", Locale.ENGLISH).withZone(IST_ZONE)
private val IST_DATETIME_FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("dd MMM yyyy, HH:mm", Locale.ENGLISH).withZone(IST_ZONE)

fun istToday(nowEpochMs: Long = System.currentTimeMillis()): LocalDate =
    Instant.ofEpochMilli(nowEpochMs).atZone(IST_ZONE).toLocalDate()

fun istGreeting(nowEpochMs: Long = System.currentTimeMillis()): String {
    val hour = Instant.ofEpochMilli(nowEpochMs).atZone(IST_ZONE).hour
    return when {
        hour < 12 -> "Good morning"
        hour < 17 -> "Good afternoon"
        else -> "Good evening"
    }
}

fun istRange(preset: DatePreset, nowEpochMs: Long = System.currentTimeMillis()): IstDateRange {
    val today = istToday(nowEpochMs)
    return when (preset) {
        DatePreset.TODAY, DatePreset.CUSTOM -> IstDateRange(today.format(DATE_FORMAT), today.format(DATE_FORMAT))
        DatePreset.YESTERDAY -> {
            val y = today.minusDays(1)
            IstDateRange(y.format(DATE_FORMAT), y.format(DATE_FORMAT))
        }
        DatePreset.LAST_7_DAYS -> IstDateRange(today.minusDays(6).format(DATE_FORMAT), today.format(DATE_FORMAT))
        DatePreset.THIS_MONTH -> IstDateRange(today.withDayOfMonth(1).format(DATE_FORMAT), today.format(DATE_FORMAT))
    }
}

fun validateDateRange(from: String, to: String, maxInclusiveDays: Long = 31): String? {
    return try {
        val fromDate = LocalDate.parse(from.trim(), DATE_FORMAT)
        val toDate = LocalDate.parse(to.trim(), DATE_FORMAT)
        when {
            fromDate.isAfter(toDate) -> DashboardStrings.invalidDateRange
            java.time.temporal.ChronoUnit.DAYS.between(fromDate, toDate) + 1L > maxInclusiveDays ->
                DashboardStrings.dateRangeTooLong
            else -> null
        }
    } catch (_: DateTimeParseException) {
        DashboardStrings.invalidDateRange
    }
}

fun isValidDateRange(from: String, to: String): Boolean =
    validateDateRange(from, to, maxInclusiveDays = 31) == null

fun istDayStartIso(day: String): String {
    val date = LocalDate.parse(day.trim(), DATE_FORMAT)
    return date.atStartOfDay(IST_ZONE).toInstant().toString()
}

fun istDayEndIso(day: String): String {
    val date = LocalDate.parse(day.trim(), DATE_FORMAT)
    return ZonedDateTime.of(date.plusDays(1), java.time.LocalTime.MIDNIGHT, IST_ZONE)
        .toInstant()
        .minusMillis(1)
        .toString()
}

fun parseIsoMillis(iso: String?): Long {
    if (iso.isNullOrBlank()) return 0L
    return try {
        Instant.parse(iso).toEpochMilli()
    } catch (_: DateTimeParseException) {
        try {
            LocalDate.parse(iso, DATE_FORMAT).atStartOfDay(IST_ZONE).toInstant().toEpochMilli()
        } catch (_: DateTimeParseException) {
            0L
        }
    }
}

fun formatIstTimeOnly(epochMillis: Long): String =
    if (epochMillis <= 0L) "—" else IST_TIME_FORMAT.format(Instant.ofEpochMilli(epochMillis))

fun formatIstDateTimeSafe(iso: String?): String {
    val millis = parseIsoMillis(iso)
    return if (millis <= 0L) "—" else formatIstDateTime(millis)
}

fun formatPercent(rate: Double?): String {
    if (rate == null || rate.isNaN() || rate.isInfinite()) return "—"
    val pct = (rate * 100.0).coerceIn(0.0, 100.0)
    return if (pct % 1.0 == 0.0) "${pct.toInt()}%" else String.format(Locale.ENGLISH, "%.1f%%", pct)
}

fun AppGetTransactionResponseState.toReceiptStatus(): ReceiptStatus = when (this) {
    AppGetTransactionResponseState.SUCCESS -> ReceiptStatus.SUCCESS
    AppGetTransactionResponseState.PENDING -> ReceiptStatus.PENDING
    AppGetTransactionResponseState.FAILED,
    AppGetTransactionResponseState.REVERSED,
    -> ReceiptStatus.FAILED
}

fun AppListReportResponseItemsItemState.toReceiptStatus(): ReceiptStatus = when (this) {
    AppListReportResponseItemsItemState.SUCCESS -> ReceiptStatus.SUCCESS
    AppListReportResponseItemsItemState.PENDING -> ReceiptStatus.PENDING
    AppListReportResponseItemsItemState.FAILED,
    AppListReportResponseItemsItemState.REVERSED,
    -> ReceiptStatus.FAILED
}

fun AppListTransactionsResponseItemsItemState.toReceiptStatus(): ReceiptStatus = when (this) {
    AppListTransactionsResponseItemsItemState.SUCCESS -> ReceiptStatus.SUCCESS
    AppListTransactionsResponseItemsItemState.PENDING -> ReceiptStatus.PENDING
    AppListTransactionsResponseItemsItemState.FAILED,
    AppListTransactionsResponseItemsItemState.REVERSED,
    -> ReceiptStatus.FAILED
}

fun AppGetTransactionResponseService.serviceCode(): String = when (this) {
    AppGetTransactionResponseService.RECHARGE -> "recharge"
    AppGetTransactionResponseService.BBPS -> "bbps"
    AppGetTransactionResponseService.BC -> "bc"
    AppGetTransactionResponseService.SETTLEMENT -> "settlement"
    AppGetTransactionResponseService.AEPS -> "aeps"
}

fun AppListReportResponseItemsItemService.serviceCode(): String = when (this) {
    AppListReportResponseItemsItemService.RECHARGE -> "recharge"
    AppListReportResponseItemsItemService.BBPS -> "bbps"
    AppListReportResponseItemsItemService.BC -> "bc"
    AppListReportResponseItemsItemService.SETTLEMENT -> "settlement"
    AppListReportResponseItemsItemService.AEPS -> "aeps"
    AppListReportResponseItemsItemService.UPI -> "upi"
    AppListReportResponseItemsItemService.PG -> "pg"
    AppListReportResponseItemsItemService.INSURANCE -> "insurance"
    AppListReportResponseItemsItemService.CMS -> "cms"
    AppListReportResponseItemsItemService.NETWORK -> "network"
    AppListReportResponseItemsItemService.CREDIT -> "credit"
}

fun AppListTransactionsResponseItemsItemService.serviceCode(): String = when (this) {
    AppListTransactionsResponseItemsItemService.RECHARGE -> "recharge"
    AppListTransactionsResponseItemsItemService.BBPS -> "bbps"
    AppListTransactionsResponseItemsItemService.BC -> "bc"
    AppListTransactionsResponseItemsItemService.SETTLEMENT -> "settlement"
    AppListTransactionsResponseItemsItemService.AEPS -> "aeps"
}

fun fieldLabel(raw: String): String {
    val spaced = raw
        .replace(Regex("([a-z])([A-Z])"), "$1 $2")
        .replace(Regex("[_-]"), " ")
        .trim()
    if (spaced.isEmpty()) return raw
    return spaced.split(" ")
        .filter { it.isNotEmpty() }
        .joinToString(" ") { word -> if (word == word.uppercase(Locale.ENGLISH)) word else word.lowercase(Locale.ENGLISH) }
        .replaceFirstChar { it.uppercaseChar() }
}

private fun isSensitiveKey(key: String): Boolean {
    val lower = key.lowercase(Locale.ENGLISH)
    return lower.contains("aadhaar") || lower.contains("pid")
}

private fun addSafeRow(rows: MutableList<ReceiptRow>, key: String, label: String, value: String?) {
    if (value.isNullOrBlank() || isSensitiveKey(key) || isSensitiveKey(label)) return
    rows.add(ReceiptRow(labelKey = key, label = label, value = value))
}

/**
 * Maps `AppGetTransactionResponse` to [ReceiptModel], mirroring `packages/history/src/receiptContent.ts`.
 * Keeps full mobile/account/consumer numbers and UTRs; omits Aadhaar and PID rows per standing rule.
 */
fun AppGetTransactionResponse.toReceiptModel(): ReceiptModel {
    val status = state.toReceiptStatus()
    val rows = mutableListOf<ReceiptRow>()
    var title = "${DashboardServiceLabels.label(service.serviceCode())} receipt"
    var amountPaise: Long? = amount
    var ref: String? = partnerRef
    var occurredIso: String = completedAt ?: updatedAt.ifBlank { createdAt }

    when (service) {
        AppGetTransactionResponseService.RECHARGE -> {
            val r = receipt
            title = "Recharge receipt"
            if (r != null) {
                amountPaise = r.amount
                ref = r.operatorRef
                occurredIso = r.completedAt
                val kindText = when (r.kind) {
                    AppGetTransactionResponseReceiptKind.PREPAID -> "Prepaid"
                    AppGetTransactionResponseReceiptKind.POSTPAID -> "Postpaid"
                    AppGetTransactionResponseReceiptKind.DTH -> "DTH"
                    AppGetTransactionResponseReceiptKind.OTT -> "OTT subscription"
                }
                addSafeRow(rows, "kind", "Recharge type", kindText)
                addSafeRow(rows, "operator", "Operator", r.operatorName)
                addSafeRow(rows, "circle", "Circle", r.circleName)
                addSafeRow(
                    rows,
                    "number",
                    if (r.kind == AppGetTransactionResponseReceiptKind.DTH) "Subscriber ID" else "Mobile number",
                    r.number,
                )
                addSafeRow(rows, "operatorRef", "Operator reference", r.operatorRef)
            }
        }
        AppGetTransactionResponseService.BBPS -> {
            val r = bbpsReceipt
            title = "Bill payment receipt"
            if (r != null) {
                amountPaise = r.amount
                ref = r.bbpsRef
                occurredIso = r.completedAt
                addSafeRow(rows, "biller", "Biller", r.billerName)
                addSafeRow(rows, "category", "Category", fieldLabel(r.category))
                (r.params as? JsonObject)?.forEach { (k, v) ->
                    val text = (v as? JsonPrimitive)?.contentOrNull
                    addSafeRow(rows, k, fieldLabel(k), text)
                }
                addSafeRow(rows, "customerName", "Customer", r.customerName)
                r.card?.let {
                    addSafeRow(rows, "card", "Card", "${it.network.name} · ••••${it.last4}")
                }
                r.billAmount?.let { addSafeRow(rows, "billAmount", "Bill amount", formatRupees(it)) }
                r.fee?.let { addSafeRow(rows, "fee", "Convenience fee", formatRupees(it)) }
                addSafeRow(rows, "billNumber", "Bill number", r.billNumber)
                addSafeRow(rows, "bbpsRef", "BBPS reference", r.bbpsRef)
                addSafeRow(rows, "approvalRef", "Approval reference", r.approvalRef)
            }
        }
        AppGetTransactionResponseService.BC -> {
            val r = dmtReceipt
            if (r != null) {
                val transfer = r.kind == AppGetTransactionResponseDmtReceiptKind.TRANSFER
                val total = r.amount + r.fee
                title = if (transfer) "Money transfer receipt" else "Account verification receipt"
                amountPaise = total
                ref = r.bankRef
                occurredIso = r.completedAt
                addSafeRow(rows, "senderMobile", "Sender mobile", r.senderMobile)
                addSafeRow(rows, "beneficiaryName", "Beneficiary", r.beneficiaryName)
                addSafeRow(rows, "bankName", "Bank", r.bankName)
                addSafeRow(rows, "accountNumber", "Account number", r.accountNumber)
                addSafeRow(rows, "ifsc", "IFSC", r.ifsc)
                r.mode?.let {
                    addSafeRow(rows, "mode", "Mode", if (it == AppGetTransactionResponseDmtReceiptMode.IMPS) "IMPS" else "NEFT")
                }
                addSafeRow(rows, "amount", if (transfer) "Transfer amount" else "Verification amount", formatRupees(r.amount))
                addSafeRow(rows, "fee", "Fee", formatRupees(r.fee))
                addSafeRow(rows, "total", "Total", formatRupees(total))
                addSafeRow(rows, "bankRef", "Bank reference", r.bankRef)
                addSafeRow(rows, "utr", "UTR", r.utr)
            } else {
                title = "Money transfer receipt"
            }
        }
        AppGetTransactionResponseService.AEPS -> {
            val r = aepsReceipt
            if (r != null) {
                val kindLabel = when (r.kind) {
                    AppGetTransactionResponseAepsReceiptKind.WITHDRAWAL -> "cash withdrawal"
                    AppGetTransactionResponseAepsReceiptKind.AADHAAR_PAY -> "payment"
                    AppGetTransactionResponseAepsReceiptKind.BALANCE -> "balance enquiry"
                    AppGetTransactionResponseAepsReceiptKind.MINI_STATEMENT -> "mini statement"
                    AppGetTransactionResponseAepsReceiptKind.CASH_DEPOSIT -> "cash deposit"
                }
                title = "AePS $kindLabel receipt"
                amountPaise = r.amount
                ref = r.rrn
                occurredIso = r.completedAt
                addSafeRow(rows, "bankName", "Bank", r.bankName)
                addSafeRow(rows, "customerMobile", "Customer mobile", r.customerMobile)
                // Standing rule: never display Aadhaar or PID on receipts or reports.
                addSafeRow(rows, "rrn", "RRN", r.rrn)
                r.balance?.let { addSafeRow(rows, "balance", "Bank balance", formatRupees(it)) }
                r.miniStatement?.forEachIndexed { idx, item ->
                    addSafeRow(
                        rows,
                        "miniStatement_$idx",
                        "Statement entry ${idx + 1}",
                        "${item.date} · ${item.narration} · ${item.direction.name.lowercase(Locale.ENGLISH).replaceFirstChar { it.uppercaseChar() }} · ${formatRupees(item.amount)}",
                    )
                }
            } else {
                title = "AePS receipt"
            }
        }
        AppGetTransactionResponseService.SETTLEMENT -> {
            val r = settlementReceipt
            if (r != null) {
                val isPayout = r.kind == AppGetTransactionResponseSettlementReceiptKind.PAYOUT
                title = if (isPayout) "Settlement payout receipt" else "Settlement verification receipt"
                amountPaise = r.total
                ref = r.bankRef
                occurredIso = r.completedAt
                addSafeRow(rows, "holderName", "Account holder", r.verifiedName ?: r.holderName)
                addSafeRow(rows, "bankName", "Bank", r.bankName)
                addSafeRow(rows, "accountNumber", "Account number", r.accountNumber)
                addSafeRow(rows, "ifsc", "IFSC", r.ifsc)
                r.mode?.let {
                    addSafeRow(rows, "mode", "Mode", if (it == AppGetTransactionResponseSettlementReceiptMode.IMPS) "IMPS" else "NEFT")
                }
                if (isPayout) addSafeRow(rows, "amount", "Payout amount", formatRupees(r.amount))
                addSafeRow(rows, "fee", "Fee", formatRupees(r.fee))
                addSafeRow(rows, "gst", "GST", formatRupees(r.gst))
                addSafeRow(rows, "total", "Total", formatRupees(r.total))
                addSafeRow(rows, "bankRef", "Bank reference", r.bankRef)
                addSafeRow(rows, "utr", "UTR", r.utr)
            } else {
                title = "Settlement receipt"
            }
        }
    }

    if (rows.isEmpty()) {
        addSafeRow(rows, "service", "Service", DashboardServiceLabels.label(service.serviceCode()))
        addSafeRow(rows, "state", "Status", state.name.lowercase(Locale.ENGLISH).replaceFirstChar { it.uppercaseChar() })
        addSafeRow(rows, "transactionId", "Transaction ID", id)
    }
    addSafeRow(rows, "relatedRefundReference", "Refund reference", relatedRefundReference)
    addSafeRow(rows, "reasonCode", "Reason", reason?.code?.name)

    return ReceiptModel(
        title = title,
        status = status,
        amountPaise = amountPaise,
        rows = rows,
        reference = ref ?: id,
        occurredAtMillis = parseIsoMillis(occurredIso),
        message = message,
    )
}

/**
 * Maps a report item to [ReportRow], keeping full mobile, account, consumer numbers and UTRs.
 */
fun AppListReportResponseItemsItem.toReportRow(): ReportRow {
    val svcLabel = DashboardServiceLabels.label(service.serviceCode())
    val kindLabel = kind?.toDisplayLabel()
    val title = if (kindLabel != null) "$svcLabel · $kindLabel" else svcLabel
    val counterparty = listOfNotNull(
        customerName,
        beneficiaryName,
        holderName,
        counterpartyName,
        operator,
        biller,
        bankName,
    ).firstOrNull { it.isNotBlank() }

    val fields = buildList {
        customerName?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow("Customer", it)) }
        beneficiaryName?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow("Beneficiary", it)) }
        holderName?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow("Account holder", it)) }
        operator?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow("Operator", it)) }
        biller?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow("Biller", it)) }
        bankName?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow("Bank", it)) }
        number?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow("Number", it)) }
        accountNumber?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow("Account", it)) }
        account?.takeIf { it.isNotBlank() && it != accountNumber }?.let { add(KitKeyValueRow("Account", it)) }
        customerMobile?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow("Customer mobile", it)) }
        senderMobile?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow("Sender mobile", it)) }
        billNumber?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow("Bill number", it)) }
        policyNumber?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow("Policy number", it)) }
        companyAccount?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow("Company A/c", it)) }
        utr?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow("UTR", it)) }
    }

    return ReportRow(
        id = id,
        title = title,
        subtitle = counterparty.orEmpty(),
        amountPaise = total.takeIf { it > 0L } ?: amount,
        status = state.toReceiptStatus(),
        occurredAtMillis = parseIsoMillis(createdAt),
        reference = utr?.takeIf { it.isNotBlank() } ?: reference?.takeIf { it.isNotBlank() } ?: id,
        fields = fields,
        statusLabel = state.name.lowercase(Locale.ENGLISH).replaceFirstChar { it.uppercaseChar() },
    )
}

/**
 * Maps a `/transactions` item (used when "All" services is selected in Reports) to [ReportRow].
 */
fun AppListTransactionsResponseItemsItem.toReportRow(): ReportRow {
    val svcLabel = DashboardServiceLabels.label(service.serviceCode())
    val fields = buildList {
        partnerRef?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow("Partner ref", it)) }
    }
    return ReportRow(
        id = id,
        title = svcLabel,
        subtitle = message?.takeIf { it.isNotBlank() }.orEmpty(),
        amountPaise = amount,
        status = state.toReceiptStatus(),
        occurredAtMillis = parseIsoMillis(createdAt),
        reference = partnerRef?.takeIf { it.isNotBlank() } ?: id,
        fields = fields,
        statusLabel = state.name.lowercase(Locale.ENGLISH).replaceFirstChar { it.uppercaseChar() },
    )
}

/**
 * Maps a report item to [ReceiptModel] for PNG Invoice sharing directly from Reports.
 */
fun AppListReportResponseItemsItem.toReceiptModel(): ReceiptModel {
    val svcLabel = DashboardServiceLabels.label(service.serviceCode())
    val rows = mutableListOf<ReceiptRow>()
    addSafeRow(rows, "transactionId", "Transaction ID", id)
    addSafeRow(rows, "service", "Service", svcLabel)
    addSafeRow(rows, "kind", "Type", kind?.toDisplayLabel())
    addSafeRow(rows, "operator", "Operator", operator)
    addSafeRow(rows, "circle", "Circle", circle)
    addSafeRow(rows, "number", "Number", number)
    addSafeRow(rows, "biller", "Biller", biller)
    addSafeRow(rows, "category", "Category", category?.let(::fieldLabel))
    addSafeRow(rows, "customerName", "Customer", customerName)
    addSafeRow(rows, "customerMobile", "Customer mobile", customerMobile)
    addSafeRow(rows, "billNumber", "Bill number", billNumber)
    addSafeRow(rows, "senderMobile", "Sender mobile", senderMobile)
    addSafeRow(rows, "beneficiaryName", "Beneficiary", beneficiaryName)
    addSafeRow(rows, "holderName", "Account holder", holderName)
    addSafeRow(rows, "bankName", "Bank", bankName)
    addSafeRow(rows, "accountNumber", "Account number", accountNumber)
    addSafeRow(rows, "account", "Account", account)
    addSafeRow(rows, "ifsc", "IFSC", ifsc)
    addSafeRow(rows, "mode", "Mode", mode?.toDisplayLabel())
    addSafeRow(rows, "utr", "UTR", utr)
    addSafeRow(rows, "policyNumber", "Policy number", policyNumber)
    addSafeRow(rows, "companyAccount", "Company account", companyAccount)
    addSafeRow(rows, "cardLast4", "Card", cardLast4?.let { "•••• $it" })
    fee?.let { addSafeRow(rows, "fee", "Fee", formatRupees(it)) }
    gst?.let { addSafeRow(rows, "gst", "GST", formatRupees(it)) }
    addSafeRow(rows, "remarks", "Remarks", remarks)
    addSafeRow(rows, "reasonCode", "Reason", reasonCode)

    return ReceiptModel(
        title = "$svcLabel invoice",
        status = state.toReceiptStatus(),
        amountPaise = total.takeIf { it > 0L } ?: amount,
        rows = rows,
        reference = utr?.takeIf { it.isNotBlank() } ?: reference?.takeIf { it.isNotBlank() } ?: id,
        occurredAtMillis = parseIsoMillis(completedAt ?: createdAt),
        message = null,
    )
}

private fun AppListReportResponseItemsItemKind.toDisplayLabel(): String = when (this) {
    AppListReportResponseItemsItemKind.PREPAID -> "Prepaid"
    AppListReportResponseItemsItemKind.POSTPAID -> "Postpaid"
    AppListReportResponseItemsItemKind.DTH -> "DTH"
    AppListReportResponseItemsItemKind.OTT -> "OTT subscription"
    AppListReportResponseItemsItemKind.TRANSFER -> "Money transfer"
    AppListReportResponseItemsItemKind.VERIFY -> "Account verification"
    AppListReportResponseItemsItemKind.PAYOUT -> "Payout"
    AppListReportResponseItemsItemKind.WITHDRAWAL -> "Cash withdrawal"
    AppListReportResponseItemsItemKind.AADHAAR_PAY -> "Aadhaar Pay"
    AppListReportResponseItemsItemKind.BALANCE -> "Balance enquiry"
    AppListReportResponseItemsItemKind.MINI_STATEMENT -> "Mini statement"
    AppListReportResponseItemsItemKind.CARD -> "Card"
    AppListReportResponseItemsItemKind.NET_BANKING -> "Net banking"
    AppListReportResponseItemsItemKind.CREDIT -> "Credit to network"
    AppListReportResponseItemsItemKind.INTER_NETWORK -> "Inter-network transfer"
    AppListReportResponseItemsItemKind.CASH_DEPOSIT -> "Cash deposit"
    AppListReportResponseItemsItemKind.DYNAMIC_QR -> "Dynamic QR"
}

private fun AppListReportResponseItemsItemMode.toDisplayLabel(): String = when (this) {
    AppListReportResponseItemsItemMode.NEFT -> "NEFT"
    AppListReportResponseItemsItemMode.RTGS -> "RTGS"
    AppListReportResponseItemsItemMode.IMPS -> "IMPS"
    AppListReportResponseItemsItemMode.CASH -> "Cash deposit"
}
