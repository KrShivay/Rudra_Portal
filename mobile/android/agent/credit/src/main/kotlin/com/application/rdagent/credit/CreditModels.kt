package com.application.rdagent.credit

import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseAccountsItem
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseAccountsItemModesItem
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseLimits
import com.application.rdagent.common.api.generated.AppListCreditDepositBanksResponseBanksItemModesItem
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.formatRupees
import java.math.BigDecimal
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

object CreditRoutes {
    const val HOME = "credit/home"
    const val CONFIRM = "credit/confirm"
    const val PENDING = "credit/pending"
    const val RECEIPT = "credit/receipt"
    const val DETAIL = "credit/detail"
    const val DEPOSIT_BANKS = "credit/deposit-banks"
}

enum class CreditTab {
    NEW_REQUEST,
    TODAY,
}

@Serializable
data class CreditSlipUploadResponse(
    val slipId: String,
)

data class CreditSlipDraft(
    val bytes: ByteArray,
    val contentType: String,
    val fileName: String,
    val slipId: String? = null,
) {
    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (other !is CreditSlipDraft) return false
        return contentType == other.contentType &&
            fileName == other.fileName &&
            slipId == other.slipId &&
            bytes.contentEquals(other.bytes)
    }

    override fun hashCode(): Int {
        var result = bytes.contentHashCode()
        result = 31 * result + contentType.hashCode()
        result = 31 * result + fileName.hashCode()
        result = 31 * result + (slipId?.hashCode() ?: 0)
        return result
    }
}

data class CreditFieldErrors(
    val accountId: String? = null,
    val mode: String? = null,
    val amount: String? = null,
    val depositDate: String? = null,
    val utr: String? = null,
    val branchName: String? = null,
    val branchCode: String? = null,
    val remarks: String? = null,
    val slip: String? = null,
) {
    val hasAny: Boolean
        get() = listOf(accountId, mode, amount, depositDate, utr, branchName, branchCode, remarks, slip)
            .any { it != null }
}

data class PreparedCreditRequest(
    val account: AppGetCreditAccountsResponseAccountsItem,
    val mode: AppGetCreditAccountsResponseAccountsItemModesItem,
    val amountPaise: Long,
    val depositDate: String,
    val utr: String,
    val branchName: String,
    val branchCode: String,
    val remarks: String,
    val editingRequestId: String? = null,
    val existingSlipId: String? = null,
) {
    val isEditing: Boolean get() = editingRequestId != null

    fun toRequestJson(slipId: String? = null, tpin: String? = null): JsonElement = buildCreditCreateRequestJson(
        accountId = account.id,
        mode = mode.apiValue,
        amountPaise = amountPaise,
        depositDate = depositDate,
        utr = utr,
        branchName = branchName,
        branchCode = branchCode,
        remarks = remarks,
        slipId = slipId,
        tpin = tpin,
    )

    fun toEditJson(slipId: String? = null, tpin: String? = null): JsonElement = buildCreditEditRequestJson(
        depositDate = depositDate,
        branchName = branchName,
        branchCode = branchCode,
        remarks = remarks,
        utr = if (mode == AppGetCreditAccountsResponseAccountsItemModesItem.CASH) null else utr,
        clearUtr = mode == AppGetCreditAccountsResponseAccountsItemModesItem.CASH,
        slipId = slipId ?: existingSlipId,
        tpin = tpin,
    )
}

val AppGetCreditAccountsResponseAccountsItemModesItem.apiValue: String
    get() = when (this) {
        AppGetCreditAccountsResponseAccountsItemModesItem.NEFT -> "neft"
        AppGetCreditAccountsResponseAccountsItemModesItem.RTGS -> "rtgs"
        AppGetCreditAccountsResponseAccountsItemModesItem.IMPS -> "imps"
        AppGetCreditAccountsResponseAccountsItemModesItem.CASH -> "cash"
    }

fun buildCreditCreateRequestJson(
    accountId: String,
    mode: String,
    amountPaise: Long,
    depositDate: String,
    utr: String = "",
    branchName: String = "",
    branchCode: String = "",
    remarks: String = "",
    slipId: String? = null,
    tpin: String? = null,
): JsonObject = buildJsonObject {
    put("accountId", accountId)
    put("mode", mode)
    put("amount", amountPaise)
    put("depositDate", depositDate)
    if (mode != "cash" && utr.trim().isNotEmpty()) {
        put("utr", utr.trim().uppercase())
    }
    val trimmedBranchName = branchName.trim()
    if (trimmedBranchName.isNotEmpty()) {
        put("branchName", trimmedBranchName)
    }
    val trimmedBranchCode = branchCode.trim()
    if (trimmedBranchCode.isNotEmpty()) {
        put("branchCode", trimmedBranchCode)
    }
    val trimmedRemarks = remarks.trim()
    if (trimmedRemarks.isNotEmpty()) {
        put("remarks", trimmedRemarks)
    }
    if (!slipId.isNullOrBlank()) {
        put("slipId", slipId)
    }
    if (!tpin.isNullOrBlank()) {
        put("tpin", tpin)
    }
}

fun buildCreditEditRequestJson(
    depositDate: String,
    branchName: String,
    branchCode: String,
    remarks: String,
    utr: String? = null,
    clearUtr: Boolean = false,
    slipId: String? = null,
    tpin: String? = null,
): JsonObject = buildJsonObject {
    put("depositDate", depositDate)
    put("branchName", branchName.trim())
    put("branchCode", branchCode.trim())
    put("remarks", remarks.trim())
    if (clearUtr) {
        put("utr", JsonNull)
    } else if (!utr.isNullOrBlank()) {
        put("utr", utr.trim().uppercase())
    }
    if (!slipId.isNullOrBlank()) {
        put("slipId", slipId)
    }
    if (!tpin.isNullOrBlank()) {
        put("tpin", tpin)
    }
}

object CreditValidation {
    const val SLIP_MAX_BYTES = 1_048_576
    val SLIP_TYPES = setOf("image/png", "image/jpeg", "application/pdf")
    val UTR_REGEX = Regex("^[A-Z0-9]{6,22}$")
    val BRANCH_NAME_REGEX = Regex("^[A-Za-z ]{1,55}$")
    val BRANCH_CODE_REGEX = Regex("^[A-Za-z0-9]{1,15}$")
    val REMARKS_REGEX = Regex("^[A-Za-z0-9,. ]{1,140}$")
    val CANCEL_REMARKS_REGEX = Regex("^[A-Za-z0-9, ]{1,140}$")
    private val AMOUNT_REGEX = Regex("^\\d+(\\.\\d{1,2})?$")
    private val DATE_REGEX = Regex("^\\d{4}-\\d{2}-\\d{2}$")
    val IST_ZONE: ZoneId = ZoneId.of("Asia/Kolkata")

    const val SLIP_TYPE_ERROR = "Choose a PNG, JPEG or PDF file."
    const val SLIP_SIZE_ERROR = "Choose a slip no larger than 1 MB."

    fun istToday(daysAgo: Long = 0, clock: Clock = Clock.system(IST_ZONE)): String =
        LocalDate.now(clock).minusDays(daysAgo).toString()

    fun isValidDate(value: String, todayIst: String = istToday(0), minIst: String = istToday(30)): Boolean {
        if (!DATE_REGEX.matches(value)) return false
        val parsed = runCatching { LocalDate.parse(value) }.getOrNull() ?: return false
        val minDate = LocalDate.parse(minIst)
        val maxDate = LocalDate.parse(todayIst)
        return !parsed.isBefore(minDate) && !parsed.isAfter(maxDate)
    }

    fun parseRupeesToPaise(input: String): Long? {
        val trimmed = input.trim()
        if (!AMOUNT_REGEX.matches(trimmed)) return null
        return runCatching {
            BigDecimal(trimmed).movePointRight(2).longValueExact()
        }.getOrNull()
    }

    fun validateSlip(bytes: ByteArray, contentType: String, lang: String = "en"): String? {
        val strings = CreditStrings.forLang(lang)
        val normalized = contentType.substringBefore(';').trim().lowercase()
        if (normalized !in SLIP_TYPES || bytes.isEmpty()) return strings.slipTypeError
        if (bytes.size > SLIP_MAX_BYTES) return strings.slipSizeError
        return null
    }

    fun validateCancelRemarks(remarks: String, lang: String = "en"): String? {
        val trimmed = remarks.trim()
        if (trimmed.isEmpty() || !CANCEL_REMARKS_REGEX.matches(trimmed)) {
            return CreditStrings.forLang(lang).cancelRemarksError
        }
        return null
    }

    fun validateForm(
        account: AppGetCreditAccountsResponseAccountsItem?,
        mode: AppGetCreditAccountsResponseAccountsItemModesItem?,
        amountInput: String,
        depositDate: String,
        utr: String,
        branchName: String,
        branchCode: String,
        remarks: String,
        slip: CreditSlipDraft?,
        limits: AppGetCreditAccountsResponseLimits?,
        editingRequestId: String? = null,
        existingSlipId: String? = null,
        clock: Clock = Clock.system(IST_ZONE),
        lang: String = "en",
    ): Pair<CreditFieldErrors, PreparedCreditRequest?> {
        val s = CreditStrings.forLang(lang)
        val isEditing = editingRequestId != null
        var accountErr: String? = null
        var modeErr: String? = null
        var amountErr: String? = null
        var dateErr: String? = null
        var utrErr: String? = null
        var branchNameErr: String? = null
        var branchCodeErr: String? = null
        var remarksErr: String? = null
        var slipErr: String? = slip?.let { validateSlip(it.bytes, it.contentType) }

        if (!isEditing) {
            if (account == null) {
                accountErr = s.accountRequiredError
            }
            if (account == null || mode == null || mode !in account.modes) {
                modeErr = s.modeRequiredError
            }
        } else {
            if (account == null) accountErr = s.accountRequiredError
            if (mode == null) modeErr = s.modeRequiredError
        }

        val paise = parseRupeesToPaise(amountInput)
        if (!isEditing) {
            if (paise == null || paise <= 0L) {
                amountErr = s.amountInvalidError
            } else if (limits != null && (paise < limits.minAmount || paise > limits.maxAmount)) {
                amountErr = s.amountRangeError(formatRupees(limits.minAmount), formatRupees(limits.maxAmount))
            }
        }

        val windowDays = (limits?.depositDateWindowDays ?: 30L).coerceAtLeast(0L)
        val todayIst = istToday(0, clock)
        val minIst = istToday(windowDays, clock)
        if (!DATE_REGEX.matches(depositDate) || runCatching { LocalDate.parse(depositDate) }.isFailure) {
            dateErr = s.dateRequiredError
        } else if (!isValidDate(depositDate, todayIst, minIst)) {
            dateErr = s.dateWindowError(windowDays)
        }

        val normalizedUtr = utr.trim().uppercase()
        if (mode != null && mode != AppGetCreditAccountsResponseAccountsItemModesItem.CASH &&
            !UTR_REGEX.matches(normalizedUtr)
        ) {
            utrErr = s.utrError
        }

        val trimmedBranchName = branchName.trim()
        if (!BRANCH_NAME_REGEX.matches(trimmedBranchName)) {
            branchNameErr = s.branchNameError
        }
        val trimmedBranchCode = branchCode.trim()
        if (!BRANCH_CODE_REGEX.matches(trimmedBranchCode)) {
            branchCodeErr = s.branchCodeError
        }
        val trimmedRemarks = remarks.trim()
        if (!REMARKS_REGEX.matches(trimmedRemarks)) {
            remarksErr = s.remarksError
        }

        if (slipErr == null && slip == null && (!isEditing || existingSlipId.isNullOrBlank())) {
            slipErr = s.slipRequiredError
        }

        val errors = CreditFieldErrors(
            accountId = accountErr,
            mode = modeErr,
            amount = amountErr,
            depositDate = dateErr,
            utr = utrErr,
            branchName = branchNameErr,
            branchCode = branchCodeErr,
            remarks = remarksErr,
            slip = slipErr,
        )
        if (errors.hasAny || account == null || mode == null || paise == null) {
            return errors to null
        }
        return errors to PreparedCreditRequest(
            account = account,
            mode = mode,
            amountPaise = paise,
            depositDate = depositDate,
            utr = normalizedUtr,
            branchName = trimmedBranchName,
            branchCode = trimmedBranchCode,
            remarks = trimmedRemarks,
            editingRequestId = editingRequestId,
            existingSlipId = existingSlipId,
        )
    }

    fun mapServerFieldErrors(
        fieldErrors: Map<String, List<String>> = emptyMap(),
        code: String? = null,
        detail: String? = null,
        lang: String = "en",
    ): CreditFieldErrors? {
        val s = CreditStrings.forLang(lang)
        val fromMap = if (fieldErrors.isNotEmpty()) {
            CreditFieldErrors(
                accountId = fieldErrors["accountId"]?.firstOrNull(),
                mode = fieldErrors["mode"]?.firstOrNull(),
                amount = fieldErrors["amount"]?.firstOrNull(),
                depositDate = fieldErrors["depositDate"]?.firstOrNull(),
                utr = fieldErrors["utr"]?.firstOrNull(),
                branchName = fieldErrors["branchName"]?.firstOrNull(),
                branchCode = fieldErrors["branchCode"]?.firstOrNull(),
                remarks = fieldErrors["remarks"]?.firstOrNull(),
                slip = (fieldErrors["slipId"] ?: fieldErrors["slip"])?.firstOrNull(),
            ).takeIf { it.hasAny }
        } else {
            null
        }
        if (fromMap != null) return fromMap

        return when (code) {
            "DUPLICATE_UTR", "FIELD_DUPLICATE_UTR" -> CreditFieldErrors(
                utr = detail?.takeIf { it.isNotBlank() }
                    ?: s.duplicateUtrError,
            )
            "FIELD_CREDIT_UTR" -> CreditFieldErrors(
                utr = detail?.takeIf { it.isNotBlank() } ?: s.utrError,
            )
            "FIELD_BRANCH_NAME" -> CreditFieldErrors(
                branchName = detail?.takeIf { it.isNotBlank() } ?: s.branchNameError,
            )
            "FIELD_BRANCH_CODE" -> CreditFieldErrors(
                branchCode = detail?.takeIf { it.isNotBlank() } ?: s.branchCodeError,
            )
            "FIELD_CREDIT_REMARKS" -> CreditFieldErrors(
                remarks = detail?.takeIf { it.isNotBlank() } ?: s.remarksError,
            )
            "FIELD_CREDIT_DATE" -> CreditFieldErrors(
                depositDate = detail?.takeIf { it.isNotBlank() } ?: s.dateRequiredError,
            )
            "FIELD_SLIP_REQUIRED" -> CreditFieldErrors(
                slip = detail?.takeIf { it.isNotBlank() } ?: s.slipRequiredError,
            )
            "FILE_TOO_LARGE", "PAYLOAD_TOO_LARGE" -> CreditFieldErrors(slip = s.slipSizeError)
            "UNSUPPORTED_FILE" -> CreditFieldErrors(slip = s.slipTypeError)
            "INVALID_SLIP" -> CreditFieldErrors(slip = s.invalidSlipError)
            "VALIDATION_ERROR" -> when {
                detail?.contains("amount", ignoreCase = true) == true ->
                    CreditFieldErrors(amount = detail)
                detail?.contains("deposit date", ignoreCase = true) == true ->
                    CreditFieldErrors(depositDate = detail)
                detail?.contains("account or payment mode", ignoreCase = true) == true ->
                    CreditFieldErrors(accountId = detail)
                detail?.contains("branch name", ignoreCase = true) == true ->
                    CreditFieldErrors(branchName = detail)
                detail?.contains("branch code", ignoreCase = true) == true ->
                    CreditFieldErrors(branchCode = detail)
                detail?.contains("remarks", ignoreCase = true) == true ->
                    CreditFieldErrors(remarks = detail)
                detail?.contains("slip", ignoreCase = true) == true ->
                    CreditFieldErrors(slip = detail)
                detail?.contains("utr", ignoreCase = true) == true ->
                    CreditFieldErrors(utr = detail)
                else -> null
            }
            else -> null
        }
    }

    fun modeLabel(mode: String, lang: String = "en"): String {
        val s = CreditStrings.forLang(lang)
        return when (mode.lowercase()) {
            "neft" -> "NEFT"
            "rtgs" -> "RTGS"
            "imps" -> "IMPS"
            "cash" -> s.modeCashDeposit
            "cheque" -> s.modeCheque
            else -> mode.uppercase()
        }
    }

    fun depositModeLabel(mode: AppListCreditDepositBanksResponseBanksItemModesItem, lang: String = "en"): String {
        val s = CreditStrings.forLang(lang)
        return when (mode) {
            AppListCreditDepositBanksResponseBanksItemModesItem.NEFT -> "NEFT"
            AppListCreditDepositBanksResponseBanksItemModesItem.RTGS -> "RTGS"
            AppListCreditDepositBanksResponseBanksItemModesItem.IMPS -> "IMPS"
            AppListCreditDepositBanksResponseBanksItemModesItem.CASH -> s.modeCashDeposit
            AppListCreditDepositBanksResponseBanksItemModesItem.CHEQUE -> s.modeCheque
        }
    }

    fun reasonMessage(code: String?, lang: String = "en"): String? {
        val s = CreditStrings.forLang(lang)
        return when (code) {
            "INSUFFICIENT_BALANCE" -> s.reasonInsufficientBalance
            "LIMIT_EXCEEDED" -> s.reasonLimitExceeded
            "PARTNER_DECLINED" -> s.reasonPartnerDeclined
            "PARTNER_TIMEOUT" -> s.reasonPartnerTimeout
            "PARTNER_REVERSED" -> s.reasonPartnerReversed
            "DEADLINE_EXCEEDED" -> s.reasonDeadlineExceeded
            "UTR_NOT_FOUND" -> s.reasonUtrNotFound
            "AMOUNT_MISMATCH" -> s.reasonAmountMismatch
            "DUPLICATE_UTR" -> s.reasonDuplicate
            "CANCELLED" -> s.reasonCancelled
            "CORE_REJECTED" -> s.reasonCoreRejected
            "CORE_UNAVAILABLE" -> s.reasonCoreUnavailable
            else -> null
        }
    }

    fun statusLabel(state: String, reasonCode: String?, lang: String = "en"): String {
        val s = CreditStrings.forLang(lang)
        return when (state.lowercase()) {
            "success" -> s.statusApproved
            "pending" -> s.pendingLabel
            else -> when (reasonCode) {
                "CANCELLED" -> s.statusCancelled
                "UTR_NOT_FOUND", "AMOUNT_MISMATCH", "DUPLICATE_UTR" -> s.statusRejected
                else -> s.statusFailed
            }
        }
    }

    fun toReceiptStatus(state: String): ReceiptStatus = when (state.lowercase()) {
        "success" -> ReceiptStatus.SUCCESS
        "pending" -> ReceiptStatus.PENDING
        else -> ReceiptStatus.FAILED
    }
}
