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
import com.application.rdagent.common.ui.AgentStrings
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
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.longOrNull

val IST_ZONE: ZoneId = ZoneId.of("Asia/Kolkata")
private val DATE_FORMAT: DateTimeFormatter = DateTimeFormatter.ISO_LOCAL_DATE
private val IST_TIME_FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm", Locale.ENGLISH).withZone(IST_ZONE)
private val IST_DATETIME_FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("dd MMM yyyy, HH:mm", Locale.ENGLISH).withZone(IST_ZONE)

fun istToday(nowEpochMs: Long = System.currentTimeMillis()): LocalDate =
    Instant.ofEpochMilli(nowEpochMs).atZone(IST_ZONE).toLocalDate()

fun istGreeting(nowEpochMs: Long = System.currentTimeMillis(), lang: String = "en"): String {
    val s = DashboardStrings.forLang(lang)
    val hour = Instant.ofEpochMilli(nowEpochMs).atZone(IST_ZONE).hour
    return when {
        hour < 12 -> s.greetingMorning
        hour < 17 -> s.greetingAfternoon
        else -> s.greetingEvening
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

fun validateDateRange(from: String, to: String, maxInclusiveDays: Long = 31, lang: String = "en"): String? {
    val strings = DashboardStrings.forLang(lang)
    return try {
        val fromDate = LocalDate.parse(from.trim(), DATE_FORMAT)
        val toDate = LocalDate.parse(to.trim(), DATE_FORMAT)
        when {
            fromDate.isAfter(toDate) -> strings.invalidDateRange
            java.time.temporal.ChronoUnit.DAYS.between(fromDate, toDate) + 1L > maxInclusiveDays ->
                strings.dateRangeTooLong
            else -> null
        }
    } catch (_: DateTimeParseException) {
        strings.invalidDateRange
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
fun AppGetTransactionResponse.toReceiptModel(lang: String = "en"): ReceiptModel {
    val s = DashboardStrings.forLang(lang)
    val agentStrings = AgentStrings.forLocale(if (lang.equals("hi", ignoreCase = true)) Locale.forLanguageTag("hi") else Locale.ENGLISH)
    val status = state.toReceiptStatus()
    val rows = mutableListOf<ReceiptRow>()
    val serviceLabel = DashboardServiceLabels.label(service.serviceCode(), lang)
    var amountPaise: Long? = amount
    var ref: String? = partnerRef
    var occurredIso: String = completedAt ?: updatedAt.ifBlank { createdAt }

    when (service) {
        AppGetTransactionResponseService.RECHARGE -> {
            val r = receipt
            addSafeRow(rows, "service", agentStrings.receiptServiceLabel, serviceLabel)
            if (r != null) {
                amountPaise = r.amount
                ref = r.operatorRef
                occurredIso = r.completedAt
                val kindText = when (r.kind) {
                    AppGetTransactionResponseReceiptKind.PREPAID -> s.prepaidLabel
                    AppGetTransactionResponseReceiptKind.POSTPAID -> s.postpaidLabel
                    AppGetTransactionResponseReceiptKind.DTH -> "DTH"
                    AppGetTransactionResponseReceiptKind.OTT -> s.ottSubscriptionLabel
                }
                addSafeRow(rows, "kind", s.rechargeTypeLabel, kindText)
                addSafeRow(rows, "operator", s.operatorLabel, r.operatorName)
                addSafeRow(rows, "circle", s.circleLabel, r.circleName)
                addSafeRow(
                    rows,
                    "number",
                    if (r.kind == AppGetTransactionResponseReceiptKind.DTH) s.subscriberIdLabel else s.mobileLabel,
                    r.number,
                )
                addSafeRow(rows, "operatorRef", s.operatorRefLabel, r.operatorRef)
            }
        }
        AppGetTransactionResponseService.BBPS -> {
            val r = bbpsReceipt
            addSafeRow(rows, "service", agentStrings.receiptServiceLabel, serviceLabel)
            if (r != null) {
                amountPaise = r.amount
                ref = r.bbpsRef
                occurredIso = r.completedAt
                addSafeRow(rows, "biller", s.billerLabel, r.billerName)
                addSafeRow(rows, "category", s.categoryLabel, fieldLabel(r.category))
                (r.params as? JsonObject)?.forEach { (k, v) ->
                    val text = (v as? JsonPrimitive)?.contentOrNull
                    addSafeRow(rows, k, fieldLabel(k), text)
                }
                addSafeRow(rows, "customerName", s.customerLabel, r.customerName)
                r.card?.let {
                    addSafeRow(rows, "card", s.cardLabel, "${it.network.name} · ••••${it.last4}")
                }
                r.billAmount?.let { addSafeRow(rows, "billAmount", s.billAmountLabel, formatRupees(it)) }
                r.fee?.let { addSafeRow(rows, "fee", s.convenienceFeeLabel, formatRupees(it)) }
                addSafeRow(rows, "billNumber", s.billNumberLabel, r.billNumber)
                addSafeRow(rows, "bbpsRef", s.bbpsRefLabel, r.bbpsRef)
                addSafeRow(rows, "approvalRef", s.approvalRefLabel, r.approvalRef)
            }
        }
        AppGetTransactionResponseService.BC -> {
            val r = dmtReceipt
            addSafeRow(rows, "service", agentStrings.receiptServiceLabel, serviceLabel)
            if (r != null) {
                val transfer = r.kind == AppGetTransactionResponseDmtReceiptKind.TRANSFER
                val total = r.amount + r.fee
                amountPaise = total
                ref = r.bankRef
                occurredIso = r.completedAt
                addSafeRow(rows, "senderMobile", s.senderMobileLabel, r.senderMobile)
                addSafeRow(rows, "beneficiaryName", s.beneficiaryLabel, r.beneficiaryName)
                addSafeRow(rows, "bankName", s.bankLabel, r.bankName)
                addSafeRow(rows, "accountNumber", s.accountNumberLabel, r.accountNumber)
                addSafeRow(rows, "ifsc", s.ifscLabel, r.ifsc)
                r.mode?.let {
                    addSafeRow(rows, "mode", s.modeLabel, if (it == AppGetTransactionResponseDmtReceiptMode.IMPS) "IMPS" else "NEFT")
                }
                addSafeRow(rows, "amount", if (transfer) s.transferAmountLabel else s.verificationAmountLabel, formatRupees(r.amount))
                addSafeRow(rows, "fee", s.feeLabel, formatRupees(r.fee))
                addSafeRow(rows, "total", s.totalLabel, formatRupees(total))
                addSafeRow(rows, "bankRef", s.bankRefLabel, r.bankRef)
                addSafeRow(rows, "utr", s.utrLabel, r.utr)
            }
        }
        AppGetTransactionResponseService.AEPS -> {
            val r = aepsReceipt
            addSafeRow(rows, "service", agentStrings.receiptServiceLabel, serviceLabel)
            if (r != null) {
                val kindLabel = when (r.kind) {
                    AppGetTransactionResponseAepsReceiptKind.WITHDRAWAL -> s.cashWithdrawalLabel
                    AppGetTransactionResponseAepsReceiptKind.AADHAAR_PAY -> "Aadhaar Pay"
                    AppGetTransactionResponseAepsReceiptKind.BALANCE -> s.balanceEnquiryLabel
                    AppGetTransactionResponseAepsReceiptKind.MINI_STATEMENT -> s.miniStatementLabel
                    AppGetTransactionResponseAepsReceiptKind.CASH_DEPOSIT -> s.cashDepositLabel
                }
                addSafeRow(rows, "kind", s.typeLabel, kindLabel)
                amountPaise = r.amount
                ref = r.rrn
                occurredIso = r.completedAt
                addSafeRow(rows, "bankName", s.bankLabel, r.bankName)
                addSafeRow(rows, "customerMobile", s.customerMobileLabel, r.customerMobile)
                // Standing rule: never display Aadhaar or PID on receipts or reports.
                addSafeRow(rows, "rrn", s.rrnLabel, r.rrn)
                r.balance?.let { addSafeRow(rows, "balance", s.bankBalanceLabel, formatRupees(it)) }
                r.miniStatement?.forEachIndexed { idx, item ->
                    val dirText = if (item.direction.name == "CREDIT") s.directionCreditLabel else s.directionDebitLabel
                    addSafeRow(
                        rows,
                        "miniStatement_$idx",
                        "${s.statementEntryPrefix} ${idx + 1}",
                        "${item.date} · ${item.narration} · $dirText · ${formatRupees(item.amount)}",
                    )
                }
            }
        }
        AppGetTransactionResponseService.SETTLEMENT -> {
            val r = settlementReceipt
            addSafeRow(rows, "service", agentStrings.receiptServiceLabel, serviceLabel)
            if (r != null) {
                val isPayout = r.kind == AppGetTransactionResponseSettlementReceiptKind.PAYOUT
                amountPaise = r.total
                ref = r.bankRef
                occurredIso = r.completedAt
                addSafeRow(rows, "holderName", s.accountHolderLabel, r.verifiedName ?: r.holderName)
                addSafeRow(rows, "bankName", s.bankLabel, r.bankName)
                addSafeRow(rows, "accountNumber", s.accountNumberLabel, r.accountNumber)
                addSafeRow(rows, "ifsc", s.ifscLabel, r.ifsc)
                r.mode?.let {
                    addSafeRow(rows, "mode", s.modeLabel, if (it == AppGetTransactionResponseSettlementReceiptMode.IMPS) "IMPS" else "NEFT")
                }
                if (isPayout) addSafeRow(rows, "amount", s.payoutAmountLabel, formatRupees(r.amount))
                addSafeRow(rows, "fee", s.feeLabel, formatRupees(r.fee))
                addSafeRow(rows, "gst", s.gstLabel, formatRupees(r.gst))
                addSafeRow(rows, "total", s.totalLabel, formatRupees(r.total))
                addSafeRow(rows, "bankRef", s.bankRefLabel, r.bankRef)
                addSafeRow(rows, "utr", s.utrLabel, r.utr)
            }
        }
    }

    if (rows.none { it.labelKey != "service" }) {
        addSafeRow(rows, "state", s.statusLabel, state.toDisplayLabel(s))
        addSafeRow(rows, "transactionId", s.transactionIdLabel, id)
    }
    addSafeRow(rows, "relatedRefundReference", s.refundReferenceLabel, relatedRefundReference)
    addSafeRow(rows, "reasonCode", s.reasonLabel, reason?.code?.name)

    return ReceiptModel(
        title = agentStrings.receiptNeutralTitle,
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
fun AppListReportResponseItemsItem.toReportRow(lang: String = "en"): ReportRow {
    val s = DashboardStrings.forLang(lang)
    val svcLabel = DashboardServiceLabels.label(service.serviceCode(), lang)
    val kindLabel = kind?.toDisplayLabel(s)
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
        customerName?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.customerLabel, it)) }
        beneficiaryName?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.beneficiaryLabel, it)) }
        holderName?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.accountHolderLabel, it)) }
        operator?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.operatorLabel, it)) }
        biller?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.billerLabel, it)) }
        bankName?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.bankLabel, it)) }
        number?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.numberLabel, it)) }
        accountNumber?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.accountLabel, it)) }
        account?.takeIf { it.isNotBlank() && it != accountNumber }?.let { add(KitKeyValueRow(s.accountLabel, it)) }
        customerMobile?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.customerMobileLabel, it)) }
        senderMobile?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.senderMobileLabel, it)) }
        billNumber?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.billNumberLabel, it)) }
        policyNumber?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.policyNumberLabel, it)) }
        companyAccount?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.companyAccountLabel, it)) }
        utr?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.utrLabel, it)) }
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
        statusLabel = state.toDisplayLabel(s),
    )
}

/**
 * Maps a `/transactions` item (used when "All" services is selected in Reports) to [ReportRow].
 */
fun AppListTransactionsResponseItemsItem.toReportRow(lang: String = "en"): ReportRow {
    val s = DashboardStrings.forLang(lang)
    val svcLabel = DashboardServiceLabels.label(service.serviceCode(), lang)
    val fields = buildList {
        partnerRef?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.partnerRefLabel, it)) }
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
        statusLabel = state.toDisplayLabel(s),
    )
}

/**
 * Maps a report item to [ReceiptModel] for PNG Invoice sharing directly from Reports.
 */
fun AppListReportResponseItemsItem.toReceiptModel(lang: String = "en"): ReceiptModel {
    val s = DashboardStrings.forLang(lang)
    val agentStrings = AgentStrings.forLocale(if (lang.equals("hi", ignoreCase = true)) Locale.forLanguageTag("hi") else Locale.ENGLISH)
    val svcLabel = DashboardServiceLabels.label(service.serviceCode(), lang)
    val rows = mutableListOf<ReceiptRow>()
    addSafeRow(rows, "transactionId", s.transactionIdLabel, id)
    addSafeRow(rows, "service", agentStrings.receiptServiceLabel, svcLabel)
    addSafeRow(rows, "kind", s.typeLabel, kind?.toDisplayLabel(s))
    addSafeRow(rows, "operator", s.operatorLabel, operator)
    addSafeRow(rows, "circle", s.circleLabel, circle)
    addSafeRow(rows, "number", s.numberLabel, number)
    addSafeRow(rows, "biller", s.billerLabel, biller)
    addSafeRow(rows, "category", s.categoryLabel, category?.let(::fieldLabel))
    addSafeRow(rows, "customerName", s.customerLabel, customerName)
    addSafeRow(rows, "customerMobile", s.customerMobileLabel, customerMobile)
    addSafeRow(rows, "billNumber", s.billNumberLabel, billNumber)
    addSafeRow(rows, "senderMobile", s.senderMobileLabel, senderMobile)
    addSafeRow(rows, "beneficiaryName", s.beneficiaryLabel, beneficiaryName)
    addSafeRow(rows, "holderName", s.accountHolderLabel, holderName)
    addSafeRow(rows, "bankName", s.bankLabel, bankName)
    addSafeRow(rows, "accountNumber", s.accountNumberLabel, accountNumber)
    addSafeRow(rows, "account", s.accountLabel, account)
    addSafeRow(rows, "ifsc", s.ifscLabel, ifsc)
    addSafeRow(rows, "mode", s.modeLabel, mode?.toDisplayLabel(s))
    addSafeRow(rows, "utr", s.utrLabel, utr)
    addSafeRow(rows, "policyNumber", s.policyNumberLabel, policyNumber)
    addSafeRow(rows, "companyAccount", s.companyAccountLabel, companyAccount)
    addSafeRow(rows, "cardLast4", s.cardLabel, cardLast4?.let { "•••• $it" })
    fee?.let { addSafeRow(rows, "fee", s.feeLabel, formatRupees(it)) }
    gst?.let { addSafeRow(rows, "gst", s.gstLabel, formatRupees(it)) }
    addSafeRow(rows, "remarks", s.remarksLabel, remarks)
    addSafeRow(rows, "reasonCode", s.reasonLabel, reasonCode)

    return ReceiptModel(
        title = agentStrings.receiptNeutralTitle,
        status = state.toReceiptStatus(),
        amountPaise = total.takeIf { it > 0L } ?: amount,
        rows = rows,
        reference = utr?.takeIf { it.isNotBlank() } ?: reference?.takeIf { it.isNotBlank() } ?: id,
        occurredAtMillis = parseIsoMillis(completedAt ?: createdAt),
        message = null,
    )
}

private fun AppGetTransactionResponseState.toDisplayLabel(s: DashboardMessageSet): String = when (this) {
    AppGetTransactionResponseState.SUCCESS -> s.statusSuccessLabel
    AppGetTransactionResponseState.PENDING -> s.statusPendingLabel
    AppGetTransactionResponseState.FAILED -> s.statusFailedLabel
    AppGetTransactionResponseState.REVERSED -> s.statusReversedLabel
}

private fun AppListReportResponseItemsItemState.toDisplayLabel(s: DashboardMessageSet): String = when (this) {
    AppListReportResponseItemsItemState.SUCCESS -> s.statusSuccessLabel
    AppListReportResponseItemsItemState.PENDING -> s.statusPendingLabel
    AppListReportResponseItemsItemState.FAILED -> s.statusFailedLabel
    AppListReportResponseItemsItemState.REVERSED -> s.statusReversedLabel
}

private fun AppListTransactionsResponseItemsItemState.toDisplayLabel(s: DashboardMessageSet): String = when (this) {
    AppListTransactionsResponseItemsItemState.SUCCESS -> s.statusSuccessLabel
    AppListTransactionsResponseItemsItemState.PENDING -> s.statusPendingLabel
    AppListTransactionsResponseItemsItemState.FAILED -> s.statusFailedLabel
    AppListTransactionsResponseItemsItemState.REVERSED -> s.statusReversedLabel
}

private fun AppListReportResponseItemsItemKind.toDisplayLabel(s: DashboardMessageSet): String = when (this) {
    AppListReportResponseItemsItemKind.PREPAID -> s.prepaidLabel
    AppListReportResponseItemsItemKind.POSTPAID -> s.postpaidLabel
    AppListReportResponseItemsItemKind.DTH -> "DTH"
    AppListReportResponseItemsItemKind.OTT -> s.ottSubscriptionLabel
    AppListReportResponseItemsItemKind.TRANSFER -> s.moneyTransferLabel
    AppListReportResponseItemsItemKind.VERIFY -> s.accountVerificationLabel
    AppListReportResponseItemsItemKind.PAYOUT -> s.payoutLabel
    AppListReportResponseItemsItemKind.WITHDRAWAL -> s.cashWithdrawalLabel
    AppListReportResponseItemsItemKind.AADHAAR_PAY -> "Aadhaar Pay"
    AppListReportResponseItemsItemKind.BALANCE -> s.balanceEnquiryLabel
    AppListReportResponseItemsItemKind.MINI_STATEMENT -> s.miniStatementLabel
    AppListReportResponseItemsItemKind.CARD -> s.cardTypeLabel
    AppListReportResponseItemsItemKind.NET_BANKING -> s.netBankingLabel
    AppListReportResponseItemsItemKind.CREDIT -> s.creditToNetworkLabel
    AppListReportResponseItemsItemKind.REVERSAL -> s.networkReversalLabel
    AppListReportResponseItemsItemKind.INTER_NETWORK -> s.interNetworkTransferLabel
    AppListReportResponseItemsItemKind.CASH_DEPOSIT -> s.cashDepositLabel
    AppListReportResponseItemsItemKind.DYNAMIC_QR -> s.dynamicQrLabel
}

private fun AppListReportResponseItemsItemMode.toDisplayLabel(s: DashboardMessageSet): String = when (this) {
    AppListReportResponseItemsItemMode.NEFT -> "NEFT"
    AppListReportResponseItemsItemMode.RTGS -> "RTGS"
    AppListReportResponseItemsItemMode.IMPS -> "IMPS"
    AppListReportResponseItemsItemMode.CASH -> s.cashDepositLabel
}

fun formatCommissionSlabRange(minAmount: Long, maxAmount: Long?, lang: String = "en"): String {
    val min = formatRupees(minAmount)
    return if (maxAmount != null) {
        "$min – ${formatRupees(maxAmount)}"
    } else {
        val above = DashboardStrings.forLang(lang).commissionAbovePrefix
        if (lang.equals("hi", ignoreCase = true)) "$min $above" else "$above $min"
    }
}

fun formatCommissionRate(rate: JsonElement): String {
    val obj = rate as? JsonObject ?: return "—"
    val type = (obj["type"] as? JsonPrimitive)?.contentOrNull
    return when (type) {
        "flat" -> {
            val amount = (obj["amount"] as? JsonPrimitive)?.longOrNull ?: return "—"
            formatRupees(amount)
        }
        "percent" -> {
            val bps = (obj["basisPoints"] as? JsonPrimitive)?.longOrNull ?: return "—"
            val pct = bps / 100.0
            val pctStr = if (pct % 1.0 == 0.0) "${pct.toInt()}%" else String.format(Locale.ENGLISH, "%.2f%%", pct)
            val base = (obj["baseAmount"] as? JsonPrimitive)?.longOrNull?.takeIf { it > 0L }
            val max = (obj["maxAmount"] as? JsonPrimitive)?.longOrNull?.takeIf { it > 0L }
            buildString {
                append(pctStr)
                if (base != null) append(" + ${formatRupees(base)}")
                if (max != null) append(" (max ${formatRupees(max)})")
            }
        }
        else -> "—"
    }
}
