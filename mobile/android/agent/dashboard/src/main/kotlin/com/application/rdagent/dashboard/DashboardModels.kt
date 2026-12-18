package com.application.rdagent.dashboard

import com.application.rdagent.common.net.AgentCallException

/** Routes owned by `:agent:dashboard`. */
object DashboardRoutes {
    const val HOME = "dashboard/home"
    const val REPORTS = "dashboard/reports"
    const val STATEMENT = "dashboard/statement"
    const val PROFILE = "dashboard/profile"
    const val PROFILE_DETAILS = "dashboard/profile/details"
    const val PROFILE_SECURITY = "dashboard/profile/security"
    const val PROFILE_DEVICES = "dashboard/profile/devices"
    const val PROFILE_TERMS = "dashboard/profile/terms"
    const val TERMS_ARG_DOC = "doc"
    const val PROFILE_TERMS_READ_PATTERN = "dashboard/profile/terms/{$TERMS_ARG_DOC}"
    const val PROFILE_IIBF = "dashboard/profile/iibf"
    const val PROFILE_PRIVACY = "dashboard/profile/privacy"
    const val PROFILE_GRIEVANCE = "dashboard/profile/grievance"
    const val PROFILE_PERMISSIONS = "dashboard/profile/permissions"
    const val PROFILE_SUPPORT = "dashboard/profile/support"
    const val PROFILE_REFERRALS = "dashboard/profile/referrals"
    const val RECEIPT_ARG_ID = "id"
    const val RECEIPT_PATTERN = "dashboard/receipt/{$RECEIPT_ARG_ID}"

    /** [doc] is the lower-case document name, for example `terms` or `referral_terms`. */
    fun termsRead(doc: String): String = "dashboard/profile/terms/$doc"

    fun receipt(id: String): String {
        val encoded = java.net.URLEncoder.encode(id, "UTF-8").replace("+", "%20")
        return "dashboard/receipt/$encoded"
    }
}

enum class DatePreset(val label: String) {
    TODAY("Today"),
    YESTERDAY("Yesterday"),
    LAST_7_DAYS("Last 7 days"),
    THIS_MONTH("This month"),
    CUSTOM("Custom"),
}

data class IstDateRange(
    val from: String,
    val to: String,
)

enum class RecentFilter(val label: String) {
    ALL("All"),
}

enum class ReportStateFilter(val apiValue: String?, val label: String) {
    ALL("success", "Successful"),
    SUCCESS("success", "Successful"),
}

data class UiError(
    val code: String,
    val message: String,
    val requestId: String? = null,
)

fun Throwable.toUiError(): UiError = when (this) {
    is AgentCallException -> UiError(
        code = code,
        message = message,
        requestId = requestId,
    )
    else -> UiError(
        code = "UNKNOWN_ERROR",
        message = message?.takeIf { it.isNotBlank() } ?: "Something went wrong. Please try again.",
    )
}

object DashboardStrings {
    const val homeTitle = "Home"
    const val reportsTitle = "Reports"
    const val statementTitle = "Statement"
    const val profileTitle = "Profile"
    const val receiptTitle = "Receipt"

    const val walletBalance = "Wallet balance"
    const val heldPrefix = "Held"
    const val addMoney = "Add money"
    const val todaysStatement = "Today's statement"
    const val todayVolume = "Today's volume"
    const val transactionsToday = "Transactions"
    const val servicesTitle = "Services"
    const val noticesTitle = "Notices"
    const val recentTransactionsTitle = "Recent transactions"
    const val viewAllReports = "View all in Reports"
    const val noRecentTitle = "No recent transactions"
    const val noRecentDescription = "Your successful transactions will appear here."
    const val noRecentFilteredTitle = "No matching transactions"

    const val filtersLabel = "Filters"
    const val applyFilters = "Apply filters"
    const val clearFilters = "Clear filters"
    const val serviceLabel = "Service"
    const val statusLabel = "Status"
    const val dateRangeLabel = "Date range"
    const val fromDateLabel = "From date (YYYY-MM-DD, IST)"
    const val toDateLabel = "To date (YYYY-MM-DD, IST)"
    const val invalidDateRange = "Enter valid dates with From on or before To."
    const val dateRangeTooLong = "Date range cannot exceed 31 days."
    const val invoicePdfNote = "Shares a PNG receipt image. PDF invoice download will be added later."
    const val allServicesLabel = "All"
    const val ledgerButtonLabel = "Ledger"
    const val fullReportsButtonLabel = "Full reports"
    const val searchLabel = "Search"
    const val searchPlaceholder = "Number, reference, or UTR"
    const val openingBalanceLabel = "Opening balance"
    const val closingBalanceLabel = "Closing balance"

    const val statementEmptyTitle = "No entries in this period"
    const val statementEmptyDescription = "Try a different date range to see wallet entries."
    const val statementErrorTitle = "Statement could not load"
    const val balanceAfterLabel = "Balance"
    const val openTransaction = "Open receipt"
    const val loadMore = "Load more"
    const val endOfStatement = "End of statement"

    const val accountSection = "Account"
    const val detailsSection = "Business and address"
    const val termsSection = "Terms and conditions"
    const val securitySection = "Security"
    const val myDetailsTitle = "My details"
    const val myDetailsSubtitle = "Business, address, and contact info"
    const val securityTitle = "Security"
    const val securitySubtitle = "App PIN, TPIN, and biometric unlock"
    const val devicesTitle = "Devices"
    const val devicesSubtitle = "Bound device and session status"
    const val termsTitle = "Terms & conditions"
    const val termsSubtitle = "Terms of use and referral terms"
    const val iibfTitle = "IIBF certificate"
    const val iibfSubtitle = "Certificate status"
    const val readTerms = "Read"
    const val termsReadHint = "Read the full document, then accept it at the bottom."
    const val termsUnavailable = "This document could not be loaded. Go back and try again."
    const val supportTitle = "Help & support"
    const val supportSubtitle = "Support details and assistance"
    const val referralsTitle = "Referrals"
    const val referralsSubtitle = "Referral code and referred agents"
    const val currentDeviceLabel = "Current device"
    const val devicePolicyNote = "Only one device can be bound to your agent account at a time. Multi-device management will appear here when the server route is available."
    const val passwordTpinWebNote = "Password and TPIN changes are currently managed on the web portal."
    const val iibfSection = "IIBF certificate"
    const val iibfStatusLabel = "Certificate status"
    const val iibfUploadedLabel = "Uploaded"
    const val iibfReviewReasonLabel = "Review note"
    const val iibfDownloadLabel = "Download certificate"
    const val referralCodeLabel = "Your referral code"
    const val referralTotalLabel = "Total referrals"
    const val referralsEmptyTitle = "No referrals yet"
    const val referralsEmptyDescription = "Share your referral code with new agents."
    const val supportHoursLabel = "Support hours"
    const val supportHoursValue = "Mon–Sat, 9:00 AM – 7:00 PM IST"
    const val supportTip = "Include your agent code and request ID when contacting support."
    const val supportClosureNote = "To close your account, contact support with your agent code. See Privacy policy > Closing your account."
    const val copyAgentCode = "Copy agent code"
    const val agentCodeLabel = "Agent code"
    const val mobileLabel = "Mobile number"
    const val accountStatusLabel = "Account status"
    const val servicesEnabledLabel = "Services"
    const val ownerNameLabel = "Owner name"
    const val businessNameLabel = "Business name"
    const val emailLabel = "Email"
    const val addressLabel = "Address"
    const val pinCodeLabel = "PIN code"
    const val districtLabel = "District"
    const val stateLabel = "State"
    const val lastUpdatedLabel = "Last updated"
    const val acceptTerms = "Accept"
    const val accepted = "Accepted"
    const val pendingAcceptance = "Not accepted"
    const val pinLabel = "PIN"
    const val tpinLabel = "TPIN"
    const val tpinChangedLabel = "TPIN last changed"
    const val moneyCooldownLabel = "Money cooldown"
    const val biometricLabel = "Fingerprint / face unlock"
    const val biometricUpdating = "Updating unlock settings…"
    const val biometricErrorTitle = "Unable to update biometric unlock"
    const val forgotPinTitle = "Forgot app PIN?"
    const val forgotPinHelp = "Sign out and complete the full sign-in flow (password and OTP) on this device to set a new app PIN."
    const val signOutLabel = "Sign out"
    const val signOutConfirmTitle = "Sign out?"
    const val signOutConfirmBody = "You will need your password and OTP or app PIN to sign in again."
    const val cancelLabel = "Cancel"
    const val closeLabel = "Close"
    const val retryLabel = "Retry"
    const val errorTitle = "Unable to load"
    const val backLabel = "Back"
    const val refreshLabel = "Refresh"
}

object DashboardServiceLabels {
    val allReportServices = listOf(
        "recharge",
        "bbps",
        "bc",
        "settlement",
        "aeps",
        "upi",
        "pg",
        "insurance",
        "cms",
        "network",
        "credit",
    )

    private val transactionDetailServices = setOf("recharge", "bbps", "bc", "settlement", "aeps")

    fun supportsTransactionDetail(service: String): Boolean = service in transactionDetailServices

    fun supportsReversed(service: String): Boolean = service == "upi" || service in transactionDetailServices

    fun label(code: String): String = when (code) {
        "recharge" -> "Recharge"
        "bbps" -> "BBPS"
        "bc", "dmt" -> "Money transfer"
        "settlement" -> "Settlement"
        "aeps" -> "AePS"
        "upi" -> "UPI cash"
        "pg" -> "Card pay"
        "insurance" -> "Insurance"
        "cms" -> "Collection"
        "network" -> "Network"
        "credit" -> "Load wallet"
        else -> code.replaceFirstChar { it.uppercaseChar() }
    }
}
