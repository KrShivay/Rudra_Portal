package com.application.rdagent.pg

import android.net.Uri
import com.application.rdagent.common.api.generated.AppListPgPaymentsResponseItemsItem
import com.application.rdagent.common.api.generated.AppAddPgAccountRequest
import com.application.rdagent.common.api.generated.AppAddPgCustomerAccountRequest
import com.application.rdagent.common.api.generated.AppCreatePgSettlementRequest
import com.application.rdagent.common.api.generated.AppCreatePgSettlementResponse
import com.application.rdagent.common.api.generated.AppGetPgConfigResponse
import com.application.rdagent.common.api.generated.AppGetPgConfigResponseCategoriesItem
import com.application.rdagent.common.api.generated.AppGetPgConfigResponseCategoriesItemId
import com.application.rdagent.common.api.generated.AppGetPgPaymentResponse
import com.application.rdagent.common.api.generated.AppGetPgPaymentResponseStatus
import com.application.rdagent.common.api.generated.AppGetPgReportResponse
import com.application.rdagent.common.api.generated.AppGetPgStatsResponse
import com.application.rdagent.common.api.generated.AppListPgAccountsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListPgCustomerAccountsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListPgReportsResponseItemsItem
import com.application.rdagent.common.api.generated.AppLookupPgBinRequest
import com.application.rdagent.common.api.generated.AppLookupPgBinResponse
import com.application.rdagent.common.api.generated.AppLookupPgCustomerRequest
import com.application.rdagent.common.api.generated.AppLookupPgCustomerResponse
import com.application.rdagent.common.api.generated.AppLookupPgCustomerResponseStatus
import com.application.rdagent.common.api.generated.AppLookupPgIfscRequest
import com.application.rdagent.common.api.generated.AppQuotePgResponse
import com.application.rdagent.common.api.generated.AppQuotePgSettlementRequest
import com.application.rdagent.common.api.generated.AppQuotePgSettlementResponse
import com.application.rdagent.common.api.generated.AppSetPgAccountStatusRequest
import com.application.rdagent.common.api.generated.AppSetPgAccountStatusRequestStatus
import com.application.rdagent.common.api.generated.AppUpdatePgCustomerProfileRequest
import com.application.rdagent.common.api.generated.AppVerifyPgAccountRequest
import com.application.rdagent.common.api.generated.AppVerifyPgBankAccountRequest
import com.application.rdagent.common.api.generated.AppVerifyPgBankAccountRequestAccountType
import com.application.rdagent.common.api.generated.AppVerifyPgBankAccountResponse
import com.application.rdagent.common.api.generated.AppVerifyPgCustomerBankAccountRequest
import com.application.rdagent.common.api.generated.AppVerifyPgCustomerBankAccountRequestAccountType
import com.application.rdagent.common.api.generated.AppVerifyPgCustomerBankAccountResponse
import com.application.rdagent.common.api.generated.AppVerifyPgCustomerOtpRequest
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.ui.AgentStrings
import com.application.rdagent.common.ui.ReceiptAudience
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReceiptRow
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.formatRupees
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

object PgRoutes {
    const val HOME = "pg/home"
    const val CONFIRM = "pg/confirm"
    const val HOSTED = "pg/hosted"
    const val STATUS = "pg/status"
    const val RECEIPT = "pg/receipt"
    const val ACCOUNTS = "pg/accounts"
    const val SETTLE = "pg/settle"
    const val REPORTS = "pg/reports"
    const val DMP = "pg/dmp"
    const val VENDOR_TRANSFER = "pg/vendor-transfer"
    const val INTRA_FT = "pg/intra-ft"
    const val INTER_FT = "pg/inter-ft"
    const val ADD_FUNDS = "pg/add-funds"
    const val CREDIT_REQUEST = "pg/credit-request"
}

enum class PgMode(val apiValue: String) {
    SETTLE_NOW("settle_now"),
    SETTLE_LATER("settle_later"),
}

enum class PgMethod(val apiValue: String) {
    CARD("card"),
    NET_BANKING("net_banking"),
}

enum class PgAccountType(val apiValue: String) {
    SAVINGS("savings"),
    CURRENT("current"),
}

enum class PgStatsPeriod(val apiValue: String) {
    DAILY("daily"),
    MONTHLY("monthly"),
}

enum class PgHostedKind {
    PAYMENT,
    DIGILOCKER,
    TOPUP,
}

enum class PgAccountOwnerScope {
    AGENT,
    CUSTOMER,
}

data class PgOutcomeDialogState(
    val status: ReceiptStatus,
    val title: String,
    val message: String,
    val requestId: String? = null,
)

data class PgFieldErrors(
    val customerMobile: String? = null,
    val customerOtp: String? = null,
    val customerEmail: String? = null,
    val customerAccount: String? = null,
    val payerMobile: String? = null,
    val category: String? = null,
    val bin: String? = null,
    val last4: String? = null,
    val amount: String? = null,
    val paymentOtp: String? = null,
    val ifsc: String? = null,
    val accountNumber: String? = null,
    val settleAccount: String? = null,
    val settleAmount: String? = null,
    val reportFrom: String? = null,
    val reportTo: String? = null,
    val reportSearch: String? = null,
)

data class PgPennyDropPreview(
    val verificationId: String,
    val accountNumber: String,
    val holderName: String,
    val bankName: String,
    val ifsc: String,
    val accountType: PgAccountType,
    val expiresAt: String,
)

data class PgUiState(
    val config: AppGetPgConfigResponse? = null,
    val pgWalletBalancePaise: Long? = null,
    val pgWalletLoading: Boolean = false,
    val statsPeriod: PgStatsPeriod = PgStatsPeriod.DAILY,
    val stats: AppGetPgStatsResponse? = null,
    val statsLoading: Boolean = false,
    val loadingInitial: Boolean = false,
    val initialError: String? = null,
    // Mode & collection form
    val mode: PgMode = PgMode.SETTLE_NOW,
    val method: PgMethod = PgMethod.CARD,
    val selectedCategory: AppGetPgConfigResponseCategoriesItemId? = null,
    val binInput: String = "",
    val last4Input: String = "",
    val lookingUpBin: Boolean = false,
    val cardInfo: AppLookupPgBinResponse? = null,
    val payerMobileInput: String = "",
    val amountInput: String = "",
    val quoting: Boolean = false,
    val quote: AppQuotePgResponse? = null,
    val submitting: Boolean = false,
    val activeSessionIdempotencyKey: String? = null,
    // Customer onboarding (Settle Now)
    val customerMobileInput: String = "",
    val lookingUpCustomer: Boolean = false,
    val customer: AppLookupPgCustomerResponse? = null,
    val onboardingOtpRef: String? = null,
    val onboardingOtpInput: String = "",
    val sendingOnboardingOtp: Boolean = false,
    val verifyingOnboardingOtp: Boolean = false,
    val startingKyc: Boolean = false,
    val checkingKyc: Boolean = false,
    val customerEmailInput: String = "",
    val savingEmail: Boolean = false,
    val customerAccounts: List<AppListPgCustomerAccountsResponseItemsItem> = emptyList(),
    val loadingCustomerAccounts: Boolean = false,
    val selectedCustomerAccountId: String? = null,
    // Payment OTP (Settle Now confirm)
    val paymentOtpRef: String? = null,
    val paymentOtpInput: String = "",
    val sendingPaymentOtp: Boolean = false,
    val verifyingPaymentOtp: Boolean = false,
    val paymentOtpVerifiedRef: String? = null,
    // Hosted flow (payment or DigiLocker)
    val hostedKind: PgHostedKind = PgHostedKind.PAYMENT,
    val hostedUrl: String? = null,
    val hostedRequestId: String? = null,
    val activePaymentId: String? = null,
    /** True when the status was opened from a report row, not from a payment just made. */
    val statusFromHistory: Boolean = false,
    val todayItems: List<AppListPgPaymentsResponseItemsItem> = emptyList(),
    val todayNextCursor: String? = null,
    val todayLoading: Boolean = false,
    val todayError: String? = null,
    val paymentStatus: AppGetPgPaymentResponse? = null,
    val pollingStatus: Boolean = false,
    val statusError: String? = null,
    val receipt: ReceiptModel? = null,
    val outcomeDialog: PgOutcomeDialogState? = null,
    val availablePendingRecord: PendingMoneyRecord? = null,
    // Bank accounts (Agent or Customer)
    val accountScope: PgAccountOwnerScope = PgAccountOwnerScope.AGENT,
    val accounts: List<AppListPgAccountsResponseItemsItem> = emptyList(),
    val accountsLoading: Boolean = false,
    val accountsError: String? = null,
    val ifscInput: String = "",
    val lookingUpIfsc: Boolean = false,
    val ifscBankName: String? = null,
    val accountNumberInput: String = "",
    val accountType: PgAccountType = PgAccountType.SAVINGS,
    val verifyingPennyDrop: Boolean = false,
    val pennyDropPreview: PgPennyDropPreview? = null,
    val addingAccount: Boolean = false,
    val otpAccount: AppListPgAccountsResponseItemsItem? = null,
    val otpInput: String = "",
    val otpError: String? = null,
    val verifyingOtp: Boolean = false,
    val accountNotice: String? = null,
    // PG wallet settlement
    val settleAccountId: String? = null,
    val settleAmountInput: String = "",
    val quotingSettlement: Boolean = false,
    val settlementQuote: AppQuotePgSettlementResponse? = null,
    val settlingWallet: Boolean = false,
    val activeSettlementIdempotencyKey: String? = null,
    // Server-driven reports
    val reportCatalogue: List<AppListPgReportsResponseItemsItem> = emptyList(),
    val selectedReportId: String? = null,
    val reportFromDate: String = currentIstDateString(),
    val reportToDate: String = currentIstDateString(),
    val reportSearchField: String = "",
    val reportSearchValue: String = "",
    val reportData: AppGetPgReportResponse? = null,
    val reportsLoading: Boolean = false,
    val reportsError: String? = null,
    val exportingCsv: Boolean = false,
    // Validation
    val fieldErrors: PgFieldErrors = PgFieldErrors(),
    val validationErrorTick: Int = 0,
) {
    fun currentCategoryConfig(): AppGetPgConfigResponseCategoriesItem? =
        config?.categories?.firstOrNull { it.id == selectedCategory }

    fun effectiveMinAmountPaise(): Long =
        currentCategoryConfig()?.minAmount ?: config?.minAmount ?: 0L

    fun effectiveMaxAmountPaise(): Long =
        currentCategoryConfig()?.maxAmount ?: config?.maxAmount ?: Long.MAX_VALUE
}

sealed interface PgNavEvent {
    data object OpenConfirm : PgNavEvent
    data object OpenHosted : PgNavEvent
    data object OpenStatus : PgNavEvent
    data object OpenReceipt : PgNavEvent
    data object OpenHistoryReceipt : PgNavEvent
    data object ReturnHome : PgNavEvent
    data object CloseHostedToHome : PgNavEvent
    data object CloseAccountsToHome : PgNavEvent
    data class OpenImpsInvoice(val transferId: String) : PgNavEvent
    data class OpenInterFtPull(val prefill: PgInterPullPrefill) : PgNavEvent
    data class OpenCreditDetails(val requestId: String) : PgNavEvent
    data object SessionExpired : PgNavEvent
}

object PgValidation {
    private val MOBILE_REGEX = Regex("^[6-9]\\d{9}$")
    private val EMAIL_REGEX = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")
    private val BIN_REGEX = Regex("^\\d{6}$")
    private val LAST4_REGEX = Regex("^\\d{4}$")
    private val AMOUNT_REGEX = Regex("^\\d{1,7}(\\.\\d{1,2})?$")
    private val ACCOUNT_REGEX = Regex("^[A-Za-z0-9]{6,40}$")
    private val IFSC_REGEX = Regex("^[A-Z]{4}[A-Z0-9]{7}$")
    private val OTP_REGEX = Regex("^\\d{6}$")
    private val DATE_REGEX = Regex("^\\d{4}-\\d{2}-\\d{2}$")

    fun validMobile(value: String): Boolean = MOBILE_REGEX.matches(value.trim())
    fun validEmail(value: String): Boolean = EMAIL_REGEX.matches(value.trim()) && value.trim().length <= 254
    fun validBin(value: String): Boolean = BIN_REGEX.matches(value.trim())
    fun validLast4(value: String): Boolean = LAST4_REGEX.matches(value.trim())
    fun validAccountNumber(value: String): Boolean = ACCOUNT_REGEX.matches(value.trim())
    fun validIfsc(value: String): Boolean = IFSC_REGEX.matches(value.trim().uppercase())
    fun validOtp(value: String): Boolean = OTP_REGEX.matches(value.trim())
    fun validDate(value: String): Boolean = DATE_REGEX.matches(value.trim())

    fun parseRupeesToPaise(input: String): Long? {
        val trimmed = input.trim()
        if (!AMOUNT_REGEX.matches(trimmed)) return null
        return try {
            BigDecimal(trimmed).movePointRight(2).longValueExact()
        } catch (_: ArithmeticException) {
            null
        }
    }

    fun mapServerFieldErrors(
        fieldErrors: Map<String, List<String>>,
        strings: PgMessageSet = PgStrings.en,
    ): PgFieldErrors {
        if (fieldErrors.isEmpty()) return PgFieldErrors()
        return PgFieldErrors(
            customerMobile = (fieldErrors["mobile"] ?: fieldErrors["customerMobile"])?.firstOrNull(),
            customerOtp = fieldErrors["otp"]?.firstOrNull(),
            customerEmail = fieldErrors["email"]?.firstOrNull(),
            customerAccount = fieldErrors["accountId"]?.firstOrNull(),
            payerMobile = fieldErrors["customerMobile"]?.firstOrNull(),
            category = fieldErrors["category"]?.firstOrNull(),
            bin = fieldErrors["bin"]?.firstOrNull(),
            last4 = fieldErrors["last4"]?.firstOrNull(),
            amount = fieldErrors["amount"]?.firstOrNull(),
            ifsc = fieldErrors["ifsc"]?.firstOrNull(),
            accountNumber = fieldErrors["accountNumber"]?.firstOrNull(),
            settleAmount = fieldErrors["amount"]?.firstOrNull(),
            reportFrom = fieldErrors["from"]?.firstOrNull(),
            reportTo = fieldErrors["to"]?.firstOrNull(),
            reportSearch = (fieldErrors["search"] ?: fieldErrors["searchField"])?.firstOrNull(),
        )
    }
}

object PgRequestBuilders {
    fun buildLookupCustomerRequest(mobile: String): AppLookupPgCustomerRequest =
        AppLookupPgCustomerRequest(mobile = mobile.trim())

    fun buildSendOnboardingOtpRequest(): JsonElement = buildJsonObject {
        put("purpose", "onboarding")
    }

    fun buildSendPaymentOtpRequest(
        amountPaise: Long,
        category: AppGetPgConfigResponseCategoriesItemId,
        expectedFeePaise: Long,
        accountId: String,
        bin: String,
        last4: String,
    ): JsonElement = buildJsonObject {
        put("purpose", "payment")
        put(
            "intent",
            buildJsonObject {
                put("amount", amountPaise)
                put("category", category.name)
                put("expectedFee", expectedFeePaise)
                put("accountId", accountId)
                put("bin", bin.trim())
                put("last4", last4.trim())
            },
        )
    }

    fun buildVerifyCustomerOtpRequest(otpRef: String, otp: String): AppVerifyPgCustomerOtpRequest =
        AppVerifyPgCustomerOtpRequest(otp = otp.trim(), otpRef = otpRef)

    fun buildUpdateCustomerProfileRequest(email: String): AppUpdatePgCustomerProfileRequest =
        AppUpdatePgCustomerProfileRequest(email = email.trim())

    fun buildLookupIfscRequest(ifsc: String): AppLookupPgIfscRequest =
        AppLookupPgIfscRequest(ifsc = ifsc.trim().uppercase())

    fun buildVerifyAgentBankAccountRequest(
        accountNumber: String,
        ifsc: String,
        accountType: PgAccountType,
    ): AppVerifyPgBankAccountRequest = AppVerifyPgBankAccountRequest(
        accountNumber = accountNumber.trim(),
        ifsc = ifsc.trim().uppercase(),
        accountType = when (accountType) {
            PgAccountType.SAVINGS -> AppVerifyPgBankAccountRequestAccountType.SAVINGS
            PgAccountType.CURRENT -> AppVerifyPgBankAccountRequestAccountType.CURRENT
        },
    )

    fun buildVerifyCustomerBankAccountRequest(
        accountNumber: String,
        ifsc: String,
        accountType: PgAccountType,
    ): AppVerifyPgCustomerBankAccountRequest = AppVerifyPgCustomerBankAccountRequest(
        accountNumber = accountNumber.trim(),
        ifsc = ifsc.trim().uppercase(),
        accountType = when (accountType) {
            PgAccountType.SAVINGS -> AppVerifyPgCustomerBankAccountRequestAccountType.SAVINGS
            PgAccountType.CURRENT -> AppVerifyPgCustomerBankAccountRequestAccountType.CURRENT
        },
    )

    fun buildAddAgentAccountRequest(verificationId: String, tpin: String): AppAddPgAccountRequest =
        AppAddPgAccountRequest(verificationId = verificationId, tpin = tpin)

    fun buildAddCustomerAccountRequest(verificationId: String, tpin: String): AppAddPgCustomerAccountRequest =
        AppAddPgCustomerAccountRequest(verificationId = verificationId, tpin = tpin)

    fun buildBinRequest(bin: String): AppLookupPgBinRequest =
        AppLookupPgBinRequest(bin = bin.trim())

    fun buildQuoteRequest(
        method: PgMethod,
        category: AppGetPgConfigResponseCategoriesItemId?,
        bin: String,
        last4: String,
        amountPaise: Long,
    ): JsonElement = buildJsonObject {
        put("method", method.apiValue)
        put("amount", amountPaise)
        if (category != null) put("category", category.name)
        if (method == PgMethod.CARD) {
            put("bin", bin.trim())
            if (last4.trim().length == 4) put("last4", last4.trim())
        }
    }

    fun buildCreateSettleNowSessionRequest(
        category: AppGetPgConfigResponseCategoriesItemId,
        bin: String,
        last4: String,
        amountPaise: Long,
        customerId: String,
        accountId: String,
        otpRef: String,
        expectedFeePaise: Long,
        tpin: String,
    ): JsonElement = buildJsonObject {
        put("mode", PgMode.SETTLE_NOW.apiValue)
        put("method", PgMethod.CARD.apiValue)
        put("category", category.name)
        put("bin", bin.trim())
        put("last4", last4.trim())
        put("amount", amountPaise)
        put("customerId", customerId)
        put("accountId", accountId)
        put("otpRef", otpRef)
        put("expectedFee", expectedFeePaise)
        put("tpin", tpin)
    }

    fun buildCreateSettleLaterSessionRequest(
        method: PgMethod,
        category: AppGetPgConfigResponseCategoriesItemId,
        bin: String,
        last4: String,
        amountPaise: Long,
        customerMobile: String,
        expectedFeePaise: Long,
        tpin: String,
    ): JsonElement = buildJsonObject {
        put("mode", PgMode.SETTLE_LATER.apiValue)
        put("method", method.apiValue)
        put("category", category.name)
        if (method == PgMethod.CARD) {
            put("bin", bin.trim())
            put("last4", last4.trim())
        }
        put("amount", amountPaise)
        put("accountId", JsonNull)
        put("customerMobile", customerMobile.trim())
        put("expectedFee", expectedFeePaise)
        put("tpin", tpin)
    }

    fun buildQuoteSettlementRequest(accountId: String, amountPaise: Long): AppQuotePgSettlementRequest =
        AppQuotePgSettlementRequest(accountId = accountId, amount = amountPaise)

    fun buildCreateSettlementRequest(
        accountId: String,
        amountPaise: Long,
        expectedChargesPaise: Long,
        tpin: String,
    ): AppCreatePgSettlementRequest = AppCreatePgSettlementRequest(
        accountId = accountId,
        amount = amountPaise,
        expectedCharges = expectedChargesPaise,
        tpin = tpin,
    )

    fun buildVerifyAccountRequest(otp: String): AppVerifyPgAccountRequest =
        AppVerifyPgAccountRequest(otp = otp.trim())

    fun buildSetAccountStatusRequest(
        activate: Boolean,
        tpin: String,
    ): AppSetPgAccountStatusRequest = AppSetPgAccountStatusRequest(
        status = if (activate) AppSetPgAccountStatusRequestStatus.ACTIVE else AppSetPgAccountStatusRequestStatus.INACTIVE,
        tpin = tpin,
    )
}

object PgUrlPolicy {
    fun isAllowedHostedUrl(url: String, allowDebugDataUrl: Boolean): Boolean {
        if (allowDebugDataUrl && url.startsWith("data:text/html")) return true
        val parsed = runCatching { Uri.parse(url) }.getOrNull() ?: return false
        return parsed.scheme.equals("https", ignoreCase = true) && !parsed.host.isNullOrBlank()
    }

    fun isReturnUrl(url: String): Boolean = parseReturnUri(url) != null

    fun extractReturnPaymentId(url: String): String? = extractReturnParam(url, "id")

    fun extractReturnCustomerId(url: String): String? = extractReturnParam(url, "customerId")

    fun extractReturnTopUpId(url: String): String? = extractReturnParam(url, "topUpId")

    private fun parseReturnUri(url: String): java.net.URI? {
        val parsed = runCatching { java.net.URI(url) }.getOrNull() ?: return null
        if (!parsed.scheme.equals("https", ignoreCase = true) || parsed.host.isNullOrBlank()) return null
        val path = parsed.path ?: return null
        return if (path.endsWith("/pg/return")) parsed else null
    }

    private fun extractReturnParam(url: String, paramName: String): String? {
        val query = parseReturnUri(url)?.rawQuery ?: return null
        return query.split('&')
            .mapNotNull { pair ->
                val idx = pair.indexOf('=')
                if (idx <= 0) null else pair.substring(0, idx) to pair.substring(idx + 1)
            }
            .firstOrNull { it.first == paramName }
            ?.second
            ?.let { runCatching { java.net.URLDecoder.decode(it, "UTF-8") }.getOrNull() }
            ?.takeIf { it.isNotBlank() }
    }
}

internal fun AppVerifyPgBankAccountResponse.toPreview(): PgPennyDropPreview = PgPennyDropPreview(
    verificationId = verificationId,
    accountNumber = accountNumber,
    holderName = holderName,
    bankName = bankName,
    ifsc = ifsc,
    accountType = if (accountType.name == "CURRENT") PgAccountType.CURRENT else PgAccountType.SAVINGS,
    expiresAt = expiresAt,
)

internal fun AppVerifyPgCustomerBankAccountResponse.toPreview(): PgPennyDropPreview = PgPennyDropPreview(
    verificationId = verificationId,
    accountNumber = accountNumber,
    holderName = holderName,
    bankName = bankName,
    ifsc = ifsc,
    accountType = if (accountType.name == "CURRENT") PgAccountType.CURRENT else PgAccountType.SAVINGS,
    expiresAt = expiresAt,
)

internal fun AppListPgAccountsResponseItemsItem.displayLabel(): String {
    val acct = accountNumber ?: "•••• $last4"
    val bank = bankName?.let { " · $it" }.orEmpty()
    return "$holderName ($acct$bank)"
}

internal fun AppListPgCustomerAccountsResponseItemsItem.displayLabel(): String {
    val acct = accountNumber ?: "•••• $last4"
    val bank = bankName?.let { " · $it" }.orEmpty()
    return "$holderName ($acct$bank)"
}

internal fun AppGetPgPaymentResponse.methodLabel(s: PgMessageSet = PgStrings.en): String {
    val cardDesc = card?.let { "${it.network} ${it.type.name.lowercase()}" } ?: s.methodNetBanking
    return last4?.let { "$cardDesc (•••• $it)" } ?: cardDesc
}

internal fun AppGetPgPaymentResponse.destinationLabel(s: PgMessageSet = PgStrings.en): String = when {
    !accountNumber.isNullOrBlank() -> listOfNotNull(holderName, accountNumber, bankName, ifsc).joinToString(" · ")
    !accountLast4.isNullOrBlank() -> s.accountEndingIn(accountLast4!!)
    else -> s.pgWalletDestination
}

internal fun AppGetPgPaymentResponse.toReceiptModel(lang: String = "en"): ReceiptModel {
    val s = PgStrings.forLang(lang)
    val agentStrings = AgentStrings.forLocale(if (lang.equals("hi", ignoreCase = true)) java.util.Locale.forLanguageTag("hi") else java.util.Locale.ENGLISH)
    return ReceiptModel(
    title = agentStrings.receiptNeutralTitle,
    status = when (status) {
        AppGetPgPaymentResponseStatus.SUCCESS -> ReceiptStatus.SUCCESS
        AppGetPgPaymentResponseStatus.PENDING -> ReceiptStatus.PENDING
        AppGetPgPaymentResponseStatus.FAILED,
        AppGetPgPaymentResponseStatus.EXPIRED,
        -> ReceiptStatus.FAILED
    },
    amountPaise = amount,
    rows = listOfNotNull(
        ReceiptRow("service", agentStrings.receiptServiceLabel, s.receiptCardPaymentService),
        ReceiptRow("payment_id", s.receiptPaymentId, id),
        mode?.let { ReceiptRow("mode", s.receiptMode, it.name.lowercase().replace('_', ' ')) },
        category?.let { ReceiptRow("category", s.receiptCategory, it.name) },
        ReceiptRow("method", s.receiptMethod, methodLabel(s)),
        customerMobile?.let { ReceiptRow("customer_mobile", s.receiptCustomerMobile, it) },
        ReceiptRow("fee", s.receiptGatewayFee, formatRupees(fee)),
        ReceiptRow("settlement", s.receiptNetSettlement, formatRupees(settlementAmount), audience = ReceiptAudience.Agent),
        ReceiptRow("destination", s.receiptDestination, destinationLabel(s)),
        accountNumber?.let { ReceiptRow("dest_account", s.receiptAccountNumber, it) },
        holderName?.let { ReceiptRow("dest_holder", s.receiptAccountHolder, it) },
        bankName?.let { ReceiptRow("dest_bank", s.receiptBankName, it) },
        ifsc?.let { ReceiptRow("dest_ifsc", s.receiptIfsc, it) },
        providerRef?.let { ReceiptRow("provider_ref", s.receiptGatewayRef, it) },
    ),
    reference = providerRef ?: id,
    occurredAtMillis = parseIsoMillis(completedAt ?: createdAt),
    message = message,
)
}

internal fun AppCreatePgSettlementResponse.toReceiptModel(lang: String = "en"): ReceiptModel {
    val s = PgStrings.forLang(lang)
    val agentStrings = AgentStrings.forLocale(if (lang.equals("hi", ignoreCase = true)) java.util.Locale.forLanguageTag("hi") else java.util.Locale.ENGLISH)
    return ReceiptModel(
    title = agentStrings.receiptNeutralTitle,
    status = ReceiptStatus.SUCCESS,
    amountPaise = amount,
    rows = listOfNotNull(
        ReceiptRow("service", agentStrings.receiptServiceLabel, s.receiptPgSettlementService),
        ReceiptRow("settlement_id", s.receiptSettlementId, id),
        ReceiptRow("amount", s.receiptSettlementAmount, formatRupees(amount)),
        ReceiptRow("service_fee", s.receiptServiceFee, formatRupees(serviceFee)),
        ReceiptRow("gst", s.receiptGst, formatRupees(gst)),
        ReceiptRow("total_charges", s.receiptTotalCharges, formatRupees(totalCharges)),
        ReceiptRow("debit_amount", s.receiptTotalWalletDebit, formatRupees(debitAmount), audience = ReceiptAudience.Agent),
        ReceiptRow("available_balance", s.receiptPgWalletBalance, formatRupees(availableBalance), audience = ReceiptAudience.Agent, walletBalancePaise = availableBalance),
        accountNumber?.let { ReceiptRow("dest_account", s.receiptAccountNumber, it) },
        holderName?.let { ReceiptRow("dest_holder", s.receiptAccountHolder, it) },
        bankName?.let { ReceiptRow("dest_bank", s.receiptBankName, it) },
        ifsc?.let { ReceiptRow("dest_ifsc", s.receiptIfsc, it) },
    ),
    reference = id,
    occurredAtMillis = parseIsoMillis(createdAt),
    message = message,
)
}

internal fun AppLookupPgCustomerResponse.isVerified(): Boolean =
    status == AppLookupPgCustomerResponseStatus.VERIFIED && digiLockerVerified

internal fun currentIstDateString(): String =
    LocalDate.now(ZoneId.of("Asia/Kolkata")).toString()

internal fun parseIsoMillis(iso: String?): Long =
    iso?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() } ?: System.currentTimeMillis()
