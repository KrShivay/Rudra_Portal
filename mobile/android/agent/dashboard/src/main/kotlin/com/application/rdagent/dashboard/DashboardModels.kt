package com.application.rdagent.dashboard

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import com.application.rdagent.common.net.AgentCallException
import java.util.Locale

/** Routes owned by `:agent:dashboard`. */
object DashboardRoutes {
    const val HOME = "dashboard/home"
    const val REPORTS = "dashboard/reports"
    const val STATEMENT = "dashboard/statement"
    const val PROFILE = "dashboard/profile"
    const val PROFILE_DETAILS = "dashboard/profile/details"
    const val PROFILE_SECURITY = "dashboard/profile/security"
    const val PROFILE_CHANGE_PASSWORD = "dashboard/profile/security/password"
    const val PROFILE_CHANGE_TPIN = "dashboard/profile/security/tpin"
    const val PROFILE_DEVICES = "dashboard/profile/devices"
    const val PROFILE_COMMISSION = "dashboard/profile/commission"
    const val PROFILE_NETWORK_CONSENT = "dashboard/profile/network-consent"
    const val PROFILE_TERMS = "dashboard/profile/terms"
    const val TERMS_ARG_DOC = "doc"
    const val PROFILE_TERMS_READ_PATTERN = "dashboard/profile/terms/{$TERMS_ARG_DOC}"
    const val PROFILE_IIBF = "dashboard/profile/iibf"
    const val PROFILE_PRIVACY = "dashboard/profile/privacy"
    const val PROFILE_GRIEVANCE = "dashboard/profile/grievance"
    const val PROFILE_PERMISSIONS = "dashboard/profile/permissions"
    const val PROFILE_SUPPORT = "dashboard/profile/support"
    const val SUPPORT_ARG_SERVICE = "service"
    const val SUPPORT_ARG_REFERENCE = "reference"
    const val PROFILE_SUPPORT_PATTERN =
        "dashboard/profile/support?$SUPPORT_ARG_SERVICE={$SUPPORT_ARG_SERVICE}&$SUPPORT_ARG_REFERENCE={$SUPPORT_ARG_REFERENCE}"
    const val PROFILE_REFERRALS = "dashboard/profile/referrals"
    const val DOWNLOADS = "dashboard/downloads"
    const val REFUNDS = "dashboard/refunds"
    const val KYC = "dashboard/kyc"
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

data class DeviceMessageSet(
    val ordersTab: String = "Orders",
    val subscriptionTab: String = "Subscription",
    val dispatchTab: String = "Dispatch",
    val subscriptionsEmptyTitle: String = "No subscriptions",
    val subscriptionsEmptyDesc: String = "Active and expired device subscriptions will appear here.",
    val subscriptionPlanLabel: String = "Plan",
    val subscriptionSerialLabel: String = "Serial",
    val subscriptionStartsLabel: String = "Starts on",
    val subscriptionEndsLabel: String = "Ends on",
    val subscriptionRenewsLabel: String = "Renews on",
    val subscriptionStatusActive: String = "Active",
    val subscriptionStatusExpired: String = "Expired",
    val subscriptionStatusPending: String = "Pending",
    val subscriptionStatusCancelled: String = "Cancelled",
    val dispatchFormTitle: String = "Dispatch to sub-agent",
    val dispatchOrderLabel: String = "Order",
    val dispatchOrderSelectHint: String = "Select an order",
    val dispatchNoOrdersTitle: String = "No orders available to dispatch",
    val dispatchNoOrdersDesc: String = "Orders with remaining units will appear here.",
    val dispatchRemainingFormat: String = "%d left",
    val dispatchMobileLabel: String = "Sub-agent mobile",
    val dispatchMobilePlaceholder: String = "10-digit mobile number",
    val dispatchLookupLabel: String = "Look up",
    val dispatchLookingUpLabel: String = "Looking up…",
    val dispatchRecipientLabel: String = "Recipient",
    val dispatchShippingLabel: String = "Shipping details",
    val dispatchShippingPlaceholder: String = "Courier, tracking, or delivery address",
    val dispatchQuantityLabel: String = "Quantity",
    val dispatchSubmitLabel: String = "Dispatch devices",
    val dispatchSubmittingLabel: String = "Dispatching…",
    val dispatchTpinTitle: String = "Authorize device dispatch",
    val dispatchPendingTitle: String = "Dispatch status pending",
    val dispatchCheckStatusLabel: String = "Check status",
    val dispatchCheckingStatusLabel: String = "Checking…",
    val dispatchRetryLabel: String = "Retry with TPIN",
    val dispatchHistoryTitle: String = "Dispatch history",
    val dispatchHistoryEmptyTitle: String = "No dispatches yet",
    val dispatchHistoryEmptyDesc: String = "Devices dispatched to sub-agents will appear here.",
    val dispatchReceiptTitle: String = "Device dispatch receipt",
    val dispatchStatusRecorded: String = "Recorded",
    val dispatchDeviceLabel: String = "Device",
    val dispatchBookingIdLabel: String = "Order ID",
    val dispatchOrderRequired: String = "Select an order with remaining units.",
    val dispatchMobileInvalid: String = "Enter a valid 10-digit mobile number.",
    val dispatchRecipientRequired: String = "Look up and confirm the sub-agent first.",
    val dispatchShippingRequired: String = "Enter shipping details (1–500 printable characters).",
    val dispatchShippingInvalid: String = "Use printable English characters only (max 500).",
    val dispatchQuantityInvalidFormat: String = "Enter a quantity between 1 and %d.",
)

data class DashboardMessageSet(
    val homeTitle: String,
    val reportsTitle: String,
    val statementTitle: String,
    val profileTitle: String,
    val receiptTitle: String,
    val walletBalance: String,
    val heldPrefix: String,
    val addMoney: String,
    val todaysStatement: String,
    val todayVolume: String,
    val transactionsToday: String,
    val servicesTitle: String,
    val noticesTitle: String,
    val recentTransactionsTitle: String,
    val viewAllReports: String,
    val noRecentTitle: String,
    val noRecentDescription: String,
    val noRecentFilteredTitle: String,
    val filtersLabel: String,
    val applyFilters: String,
    val clearFilters: String,
    val serviceLabel: String,
    val statusLabel: String,
    val dateRangeLabel: String,
    val fromDateLabel: String,
    val toDateLabel: String,
    val invalidDateRange: String,
    val dateRangeTooLong: String,
    val invoicePdfNote: String,
    val allServicesLabel: String,
    val ledgerButtonLabel: String,
    val fullReportsButtonLabel: String,
    val searchLabel: String,
    val searchPlaceholder: String,
    val openingBalanceLabel: String,
    val closingBalanceLabel: String,
    val statementEmptyTitle: String,
    val statementEmptyDescription: String,
    val statementErrorTitle: String,
    val balanceAfterLabel: String,
    val openTransaction: String,
    val loadMore: String,
    val endOfStatement: String,
    val accountSection: String,
    val detailsSection: String,
    val termsSection: String,
    val securitySection: String,
    val myDetailsTitle: String,
    val myDetailsSubtitle: String,
    val securityTitle: String,
    val securitySubtitle: String,
    val devicesTitle: String,
    val devicesSubtitle: String,
    val termsTitle: String,
    val networkConsentTitle: String = "Network consent",
    val networkConsentSubtitle: String = "Credit and reversal consent",
    val termsSubtitle: String,
    val iibfTitle: String,
    val iibfSubtitle: String,
    val readTerms: String,
    val termsReadHint: String,
    val termsUnavailable: String,
    val supportTitle: String,
    val supportSubtitle: String,
    val referralsTitle: String,
    val referralsSubtitle: String,
    val currentDeviceLabel: String,
    val bindingLabel: String = "Binding",
    val bindingActiveValue: String = "Active",
    val devicePolicyNote: String,
    val passwordTpinWebNote: String,
    val iibfSection: String,
    val iibfStatusLabel: String,
    val iibfUploadedLabel: String,
    val iibfReviewReasonLabel: String,
    val iibfDownloadLabel: String,
    val referralCodeLabel: String,
    val referralTotalLabel: String,
    val referralsEmptyTitle: String,
    val referralsEmptyDescription: String,
    val supportHoursLabel: String,
    val supportHoursValue: String,
    val supportTip: String,
    val supportClosureNote: String,
    val copyAgentCode: String,
    val agentCodeLabel: String,
    val mobileLabel: String,
    val accountStatusLabel: String,
    val servicesEnabledLabel: String,
    val ownerNameLabel: String,
    val businessNameLabel: String,
    val emailLabel: String,
    val addressLabel: String,
    val pinCodeLabel: String,
    val districtLabel: String,
    val stateLabel: String,
    val lastUpdatedLabel: String,
    val acceptTerms: String,
    val accepted: String,
    val pendingAcceptance: String,
    val pinLabel: String,
    val tpinLabel: String,
    val tpinChangedLabel: String,
    val moneyCooldownLabel: String,
    val biometricLabel: String,
    val biometricUpdating: String,
    val biometricErrorTitle: String,
    val forgotPinTitle: String,
    val forgotPinHelp: String,
    val signOutLabel: String,
    val signOutConfirmTitle: String,
    val signOutConfirmBody: String,
    val cancelLabel: String,
    val closeLabel: String,
    val retryLabel: String,
    val errorTitle: String,
    val backLabel: String,
    val refreshLabel: String,
    // Receipt & report mapping labels
    val rechargeTypeLabel: String,
    val operatorLabel: String,
    val circleLabel: String,
    val subscriberIdLabel: String,
    val operatorRefLabel: String,
    val billerLabel: String,
    val categoryLabel: String,
    val customerLabel: String,
    val cardLabel: String,
    val billAmountLabel: String,
    val convenienceFeeLabel: String,
    val billNumberLabel: String,
    val bbpsRefLabel: String,
    val approvalRefLabel: String,
    val senderMobileLabel: String,
    val beneficiaryLabel: String,
    val bankLabel: String,
    val accountNumberLabel: String,
    val ifscLabel: String,
    val modeLabel: String,
    val transferAmountLabel: String,
    val verificationAmountLabel: String,
    val feeLabel: String,
    val totalLabel: String,
    val bankRefLabel: String,
    val utrLabel: String,
    val typeLabel: String,
    val rrnLabel: String,
    val bankBalanceLabel: String,
    val statementEntryPrefix: String,
    val accountHolderLabel: String,
    val payoutAmountLabel: String,
    val gstLabel: String,
    val transactionIdLabel: String,
    val refundReferenceLabel: String,
    val reasonLabel: String,
    val numberLabel: String,
    val accountLabel: String,
    val customerMobileLabel: String,
    val policyNumberLabel: String,
    val companyAccountLabel: String,
    val partnerRefLabel: String,
    val remarksLabel: String,
    val prepaidLabel: String,
    val postpaidLabel: String,
    val ottSubscriptionLabel: String,
    val cashWithdrawalLabel: String,
    val balanceEnquiryLabel: String,
    val miniStatementLabel: String,
    val cashDepositLabel: String,
    val moneyTransferLabel: String,
    val accountVerificationLabel: String,
    val payoutLabel: String,
    val netBankingLabel: String,
    val creditToNetworkLabel: String,
    val networkReversalLabel: String,
    val interNetworkTransferLabel: String,
    val dynamicQrLabel: String,
    val cardTypeLabel: String,
    val directionCreditLabel: String,
    val directionDebitLabel: String,
    val statusSuccessLabel: String,
    val statusPendingLabel: String,
    val statusFailedLabel: String,
    val statusReversedLabel: String,
    val openMenuContentDescription: String = "Open menu",
    val reportsEmptyDesc: String = "Successful transactions for this period will appear here.",
    val reportsEmptyFilteredDesc: String = "No successful transactions match the selected filters.",
    val greetingMorning: String = "Good morning",
    val greetingAfternoon: String = "Good afternoon",
    val greetingEvening: String = "Good evening",
    val commissionTitle: String = "Commission",
    val commissionSubtitle: String = "Commission plan and earnings",
    val commissionPlanTab: String = "Plan",
    val commissionEarningsTab: String = "Earnings",
    val commissionTotalEarnedLabel: String = "Total earned",
    val commissionTransactionsLabel: String = "Transactions",
    val commissionSlabsEmptyTitle: String = "No commission slabs",
    val commissionSlabsEmptyDesc: String = "Commission slabs for your enabled services will appear here.",
    val commissionEarningsEmptyTitle: String = "No earnings in this period",
    val commissionEarningsEmptyDesc: String = "Commission earned for this period will appear here.",
    val commissionSlabRangeLabel: String = "Amount range",
    val commissionSlabRateLabel: String = "Rate",
    val commissionKindCommission: String = "Commission",
    val commissionKindCharge: String = "Charge",
    val commissionAbovePrefix: String = "Above",
    val deviceBookingsSection: String = "Device bookings",
    val deviceCatalogueSection: String = "Available devices",
    val deviceBookingsEmptyTitle: String = "No device bookings",
    val deviceBookingsEmptyDesc: String = "Your RD and mATM device bookings will appear here.",
    val deviceCatalogueEmptyTitle: String = "No devices in catalogue",
    val deviceStatusAvailable: String = "Available",
    val deviceStatusUnavailable: String = "Unavailable",
    val deviceQuantityLabel: String = "Quantity",
    val deviceCourierLabel: String = "Courier",
    val deviceTrackingLabel: String = "Tracking",
    val deviceKindRd: String = "RD Scanner",
    val deviceKindMatm: String = "mATM",
    val devices: DeviceMessageSet = DeviceMessageSet(),
)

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
    const val changePasswordTitle = "Change password"
    const val changePasswordSubtitle = "Update your portal and sign-in password"
    const val changePasswordHelp = "8–20 characters, at least one letter and one digit."
    const val passwordPasteBlocked = "Paste is off for passwords. Please type it."
    const val currentPasswordLabel = "Current password"
    const val newPasswordLabel = "New password"
    const val confirmPasswordLabel = "Confirm new password"
    const val changePasswordSubmit = "Update password"
    const val changingPasswordLabel = "Updating…"
    const val currentPasswordRequired = "Enter your current password."
    const val newPasswordTooShort = "8–20 characters, at least one letter and one digit."
    const val confirmPasswordMismatch = "Passwords do not match."
    const val passwordChangedTitle = "Password changed"
    const val passwordChangedMessage = "Your password has been updated. All other sessions have been signed out."
    const val changeTpinTitle = "Change TPIN"
    const val changeTpinSubtitle = "Verify with SMS OTP and set a new 6-digit TPIN"
    const val setupTpinTitle = "Set up TPIN"
    const val setupTpinSubtitle = "Set a 6-digit transaction PIN for money transfers"
    const val tpinChangeOtpHelp = "Send a 6-digit OTP to your registered mobile number, then enter your new 6-digit TPIN."
    const val tpinSetupHelp = "Choose a 6-digit transaction PIN. Avoid repeated or sequential digits and do not reuse your sign-in PIN."
    const val sendOtpLabel = "Send OTP"
    const val sendingOtpLabel = "Sending…"
    const val resendOtpLabel = "Resend OTP"
    const val resendInFormat = "Resend in %ds"
    const val sendsLeftFormat = "%d OTP sends left"
    const val otpLabel = "SMS OTP"
    const val newTpinLabel = "New 6-digit TPIN"
    const val confirmTpinLabel = "Confirm 6-digit TPIN"
    const val changeTpinSubmit = "Update TPIN"
    const val changingTpinLabel = "Updating…"
    const val setupTpinSubmit = "Save TPIN"
    const val settingUpTpinLabel = "Saving…"
    const val otpRequiredError = "Enter the 6-digit OTP."
    const val tpinSixDigitsError = "Enter a 6-digit TPIN."
    const val tpinConfirmMismatchError = "TPINs do not match."
    const val tpinChangedTitle = "TPIN changed"
    const val tpinChangedMessage = "Your TPIN has been updated. All other sessions have been signed out."
    const val tpinSetupTitleSuccess = "TPIN set up"
    const val tpinSetupMessageSuccess = "Your TPIN is now active. All other sessions have been signed out."
    const val attemptsLeftFormat = "%d attempts left"
    const val signOutLabel = "Sign out"
    const val signOutConfirmTitle = "Sign out?"
    const val signOutConfirmBody = "You will need your password and OTP or app PIN to sign in again."
    const val cancelLabel = "Cancel"
    const val closeLabel = "Close"
    const val retryLabel = "Retry"
    const val errorTitle = "Unable to load"
    const val backLabel = "Back"
    const val refreshLabel = "Refresh"

    val en = DashboardMessageSet(
        homeTitle = homeTitle,
        reportsTitle = reportsTitle,
        statementTitle = statementTitle,
        profileTitle = profileTitle,
        receiptTitle = receiptTitle,
        walletBalance = walletBalance,
        heldPrefix = heldPrefix,
        addMoney = addMoney,
        todaysStatement = todaysStatement,
        todayVolume = todayVolume,
        transactionsToday = transactionsToday,
        servicesTitle = servicesTitle,
        noticesTitle = noticesTitle,
        recentTransactionsTitle = recentTransactionsTitle,
        viewAllReports = viewAllReports,
        noRecentTitle = noRecentTitle,
        noRecentDescription = noRecentDescription,
        noRecentFilteredTitle = noRecentFilteredTitle,
        filtersLabel = filtersLabel,
        applyFilters = applyFilters,
        clearFilters = clearFilters,
        serviceLabel = serviceLabel,
        statusLabel = statusLabel,
        dateRangeLabel = dateRangeLabel,
        fromDateLabel = fromDateLabel,
        toDateLabel = toDateLabel,
        invalidDateRange = invalidDateRange,
        dateRangeTooLong = dateRangeTooLong,
        invoicePdfNote = invoicePdfNote,
        allServicesLabel = allServicesLabel,
        ledgerButtonLabel = ledgerButtonLabel,
        fullReportsButtonLabel = fullReportsButtonLabel,
        searchLabel = searchLabel,
        searchPlaceholder = searchPlaceholder,
        openingBalanceLabel = openingBalanceLabel,
        closingBalanceLabel = closingBalanceLabel,
        statementEmptyTitle = statementEmptyTitle,
        statementEmptyDescription = statementEmptyDescription,
        statementErrorTitle = statementErrorTitle,
        balanceAfterLabel = balanceAfterLabel,
        openTransaction = openTransaction,
        loadMore = loadMore,
        endOfStatement = endOfStatement,
        accountSection = accountSection,
        detailsSection = detailsSection,
        termsSection = termsSection,
        securitySection = securitySection,
        myDetailsTitle = myDetailsTitle,
        myDetailsSubtitle = myDetailsSubtitle,
        securityTitle = securityTitle,
        securitySubtitle = securitySubtitle,
        devicesTitle = devicesTitle,
        devicesSubtitle = devicesSubtitle,
        termsTitle = termsTitle,
        termsSubtitle = termsSubtitle,
        iibfTitle = iibfTitle,
        iibfSubtitle = iibfSubtitle,
        readTerms = readTerms,
        termsReadHint = termsReadHint,
        termsUnavailable = termsUnavailable,
        supportTitle = supportTitle,
        supportSubtitle = supportSubtitle,
        referralsTitle = referralsTitle,
        referralsSubtitle = referralsSubtitle,
        currentDeviceLabel = currentDeviceLabel,
        devicePolicyNote = devicePolicyNote,
        passwordTpinWebNote = passwordTpinWebNote,
        iibfSection = iibfSection,
        iibfStatusLabel = iibfStatusLabel,
        iibfUploadedLabel = iibfUploadedLabel,
        iibfReviewReasonLabel = iibfReviewReasonLabel,
        iibfDownloadLabel = iibfDownloadLabel,
        referralCodeLabel = referralCodeLabel,
        referralTotalLabel = referralTotalLabel,
        referralsEmptyTitle = referralsEmptyTitle,
        referralsEmptyDescription = referralsEmptyDescription,
        supportHoursLabel = supportHoursLabel,
        supportHoursValue = supportHoursValue,
        supportTip = supportTip,
        supportClosureNote = supportClosureNote,
        copyAgentCode = copyAgentCode,
        agentCodeLabel = agentCodeLabel,
        mobileLabel = mobileLabel,
        accountStatusLabel = accountStatusLabel,
        servicesEnabledLabel = servicesEnabledLabel,
        ownerNameLabel = ownerNameLabel,
        businessNameLabel = businessNameLabel,
        emailLabel = emailLabel,
        addressLabel = addressLabel,
        pinCodeLabel = pinCodeLabel,
        districtLabel = districtLabel,
        stateLabel = stateLabel,
        lastUpdatedLabel = lastUpdatedLabel,
        acceptTerms = acceptTerms,
        accepted = accepted,
        pendingAcceptance = pendingAcceptance,
        pinLabel = pinLabel,
        tpinLabel = tpinLabel,
        tpinChangedLabel = tpinChangedLabel,
        moneyCooldownLabel = moneyCooldownLabel,
        biometricLabel = biometricLabel,
        biometricUpdating = biometricUpdating,
        biometricErrorTitle = biometricErrorTitle,
        forgotPinTitle = forgotPinTitle,
        forgotPinHelp = forgotPinHelp,
        signOutLabel = signOutLabel,
        signOutConfirmTitle = signOutConfirmTitle,
        signOutConfirmBody = signOutConfirmBody,
        cancelLabel = cancelLabel,
        closeLabel = closeLabel,
        retryLabel = retryLabel,
        errorTitle = errorTitle,
        backLabel = backLabel,
        refreshLabel = refreshLabel,
        rechargeTypeLabel = "Recharge type",
        operatorLabel = "Operator",
        circleLabel = "Circle",
        subscriberIdLabel = "Subscriber ID",
        operatorRefLabel = "Operator reference",
        billerLabel = "Biller",
        categoryLabel = "Category",
        customerLabel = "Customer",
        cardLabel = "Card",
        billAmountLabel = "Bill amount",
        convenienceFeeLabel = "Convenience fee",
        billNumberLabel = "Bill number",
        bbpsRefLabel = "BBPS reference",
        approvalRefLabel = "Approval reference",
        senderMobileLabel = "Sender mobile",
        beneficiaryLabel = "Beneficiary",
        bankLabel = "Bank",
        accountNumberLabel = "Account number",
        ifscLabel = "IFSC",
        modeLabel = "Mode",
        transferAmountLabel = "Transfer amount",
        verificationAmountLabel = "Verification amount",
        feeLabel = "Fee",
        totalLabel = "Total",
        bankRefLabel = "Bank reference",
        utrLabel = "UTR",
        typeLabel = "Type",
        rrnLabel = "RRN",
        bankBalanceLabel = "Bank balance",
        statementEntryPrefix = "Statement entry",
        accountHolderLabel = "Account holder",
        payoutAmountLabel = "Payout amount",
        gstLabel = "GST",
        transactionIdLabel = "Transaction ID",
        refundReferenceLabel = "Refund reference",
        reasonLabel = "Reason",
        numberLabel = "Number",
        accountLabel = "Account",
        customerMobileLabel = "Customer mobile",
        policyNumberLabel = "Policy number",
        companyAccountLabel = "Company A/c",
        partnerRefLabel = "Partner ref",
        remarksLabel = "Remarks",
        prepaidLabel = "Prepaid",
        postpaidLabel = "Postpaid",
        ottSubscriptionLabel = "OTT subscription",
        cashWithdrawalLabel = "Cash withdrawal",
        balanceEnquiryLabel = "Balance enquiry",
        miniStatementLabel = "Mini statement",
        cashDepositLabel = "Cash deposit",
        moneyTransferLabel = "Money transfer",
        accountVerificationLabel = "Account verification",
        payoutLabel = "Payout",
        netBankingLabel = "Net banking",
        creditToNetworkLabel = "Credit to network",
        networkReversalLabel = "Network reversal",
        interNetworkTransferLabel = "Inter-network transfer",
        dynamicQrLabel = "Dynamic QR",
        cardTypeLabel = "Card",
        directionCreditLabel = "Credit",
        directionDebitLabel = "Debit",
        statusSuccessLabel = "Success",
        statusPendingLabel = "Pending",
        statusFailedLabel = "Failed",
        statusReversedLabel = "Reversed",
    )

    val hi = DashboardMessageSet(
        homeTitle = "होम",
        reportsTitle = "रिपोर्ट",
        statementTitle = "स्टेटमेंट",
        profileTitle = "प्रोफ़ाइल",
        receiptTitle = "रसीद",
        walletBalance = "वॉलेट बैलेंस",
        heldPrefix = "रोका गया",
        addMoney = "पैसे जोड़ें",
        todaysStatement = "आज का स्टेटमेंट",
        todayVolume = "आज का वॉल्यूम",
        transactionsToday = "लेनदेन",
        servicesTitle = "सेवाएँ",
        noticesTitle = "सूचनाएँ",
        recentTransactionsTitle = "हाल के लेनदेन",
        viewAllReports = "रिपोर्ट में सभी देखें",
        noRecentTitle = "कोई हाल का लेनदेन नहीं",
        noRecentDescription = "आपके सफल लेनदेन यहाँ दिखाई देंगे।",
        noRecentFilteredTitle = "कोई मिलान वाला लेनदेन नहीं",
        filtersLabel = "फ़िल्टर",
        applyFilters = "फ़िल्टर लागू करें",
        clearFilters = "फ़िल्टर साफ़ करें",
        serviceLabel = "सेवा",
        statusLabel = "स्थिति",
        dateRangeLabel = "तारीख सीमा",
        fromDateLabel = "प्रारंभ तारीख (YYYY-MM-DD, IST)",
        toDateLabel = "अंतिम तारीख (YYYY-MM-DD, IST)",
        invalidDateRange = "मान्य तारीखें दर्ज करें जहाँ प्रारंभ तारीख अंतिम तारीख से पहले या बराबर हो।",
        dateRangeTooLong = "तारीख सीमा 31 दिनों से अधिक नहीं हो सकती।",
        invoicePdfNote = "PNG रसीद छवि साझा की जाती है। PDF इनवॉइस डाउनलोड बाद में जोड़ा जाएगा।",
        allServicesLabel = "सभी",
        ledgerButtonLabel = "लेज़र",
        fullReportsButtonLabel = "पूरी रिपोर्ट",
        searchLabel = "खोजें",
        searchPlaceholder = "नंबर, संदर्भ या UTR",
        openingBalanceLabel = "प्रारंभिक बैलेंस",
        closingBalanceLabel = "अंतिम बैलेंस",
        statementEmptyTitle = "इस अवधि में कोई प्रविष्टि नहीं",
        statementEmptyDescription = "वॉलेट प्रविष्टियाँ देखने के लिए कोई अन्य तारीख सीमा चुनें।",
        statementErrorTitle = "स्टेटमेंट लोड नहीं हो सका",
        balanceAfterLabel = "बैलेंस",
        openTransaction = "रसीद खोलें",
        loadMore = "और लोड करें",
        endOfStatement = "स्टेटमेंट समाप्त",
        accountSection = "खाता",
        detailsSection = "व्यवसाय और पता",
        termsSection = "नियम एवं शर्तें",
        securitySection = "सुरक्षा",
        myDetailsTitle = "मेरा विवरण",
        myDetailsSubtitle = "व्यवसाय, पता और संपर्क जानकारी",
        securityTitle = "सुरक्षा",
        securitySubtitle = "ऐप PIN, TPIN और बायोमेट्रिक अनलॉक",
        devicesTitle = "डिवाइस",
        devicesSubtitle = "लिंक किया गया डिवाइस और सत्र स्थिति",
        termsTitle = "नियम एवं शर्तें",
        networkConsentTitle = "नेटवर्क सहमति",
        networkConsentSubtitle = "क्रेडिट और रिवर्सल सहमति",
        termsSubtitle = "उपयोग की शर्तें और रेफ़रल नियम",
        iibfTitle = "IIBF प्रमाणपत्र",
        iibfSubtitle = "प्रमाणपत्र स्थिति",
        readTerms = "पढ़ें",
        termsReadHint = "पूरा दस्तावेज़ पढ़ें, फिर नीचे स्वीकार करें।",
        termsUnavailable = "यह दस्तावेज़ लोड नहीं हो सका। वापस जाएँ और पुनः प्रयास करें।",
        supportTitle = "सहायता और समर्थन",
        supportSubtitle = "सहायता विवरण और मदद",
        referralsTitle = "रेफ़रल",
        referralsSubtitle = "रेफ़रल कोड और रेफ़र किए गए एजेंट",
        currentDeviceLabel = "वर्तमान डिवाइस",
        bindingLabel = "बाइंडिंग",
        bindingActiveValue = "सक्रिय",
        devicePolicyNote = "आपके एजेंट खाते से एक समय में केवल एक डिवाइस लिंक हो सकता है। सर्वर रूट उपलब्ध होने पर मल्टी-डिवाइस प्रबंधन यहाँ दिखाई देगा।",
        passwordTpinWebNote = "पासवर्ड और TPIN परिवर्तन वर्तमान में वेब पोर्टल पर प्रबंधित किए जाते हैं।",
        iibfSection = "IIBF प्रमाणपत्र",
        iibfStatusLabel = "प्रमाणपत्र स्थिति",
        iibfUploadedLabel = "अपलोड किया गया",
        iibfReviewReasonLabel = "समीक्षा टिप्पणी",
        iibfDownloadLabel = "प्रमाणपत्र डाउनलोड करें",
        referralCodeLabel = "आपका रेफ़रल कोड",
        referralTotalLabel = "कुल रेफ़रल",
        referralsEmptyTitle = "अभी कोई रेफ़रल नहीं",
        referralsEmptyDescription = "नए एजेंटों के साथ अपना रेफ़रल कोड साझा करें।",
        supportHoursLabel = "सहायता समय",
        supportHoursValue = "सोम–शनि, सुबह 9:00 – शाम 7:00 IST",
        supportTip = "सहायता से संपर्क करते समय अपना एजेंट कोड और अनुरोध ID शामिल करें।",
        supportClosureNote = "अपना खाता बंद करने के लिए अपने एजेंट कोड के साथ सहायता से संपर्क करें। गोपनीयता नीति > खाता बंद करना देखें।",
        copyAgentCode = "एजेंट कोड कॉपी करें",
        agentCodeLabel = "एजेंट कोड",
        mobileLabel = "मोबाइल नंबर",
        accountStatusLabel = "खाता स्थिति",
        servicesEnabledLabel = "सेवाएँ",
        ownerNameLabel = "मालिक का नाम",
        businessNameLabel = "व्यवसाय का नाम",
        emailLabel = "ईमेल",
        addressLabel = "पता",
        pinCodeLabel = "पिन कोड",
        districtLabel = "ज़िला",
        stateLabel = "राज्य",
        lastUpdatedLabel = "अंतिम अपडेट",
        acceptTerms = "स्वीकार करें",
        accepted = "स्वीकृत",
        pendingAcceptance = "स्वीकृत नहीं",
        pinLabel = "PIN",
        tpinLabel = "TPIN",
        tpinChangedLabel = "TPIN अंतिम परिवर्तन",
        moneyCooldownLabel = "मनी कूलडाउन",
        biometricLabel = "फिंगरप्रिंट / चेहरा अनलॉक",
        biometricUpdating = "अनलॉक सेटिंग्स अपडेट हो रही हैं…",
        biometricErrorTitle = "बायोमेट्रिक अनलॉक अपडेट नहीं हो सका",
        forgotPinTitle = "ऐप PIN भूल गए?",
        forgotPinHelp = "नया ऐप PIN सेट करने के लिए साइन आउट करें और इस डिवाइस पर पूरा साइन-इन (पासवर्ड और OTP) पूरा करें।",
        signOutLabel = "साइन आउट",
        signOutConfirmTitle = "साइन आउट करें?",
        signOutConfirmBody = "दोबारा साइन इन करने के लिए आपको पासवर्ड और OTP या ऐप PIN की आवश्यकता होगी।",
        cancelLabel = "रद्द करें",
        closeLabel = "बंद करें",
        retryLabel = "पुनः प्रयास करें",
        errorTitle = "लोड नहीं हो सका",
        backLabel = "वापस",
        refreshLabel = "रीफ़्रेश करें",
        rechargeTypeLabel = "रीचार्ज प्रकार",
        operatorLabel = "ऑपरेटर",
        circleLabel = "सर्कल",
        subscriberIdLabel = "सब्सक्राइबर ID",
        operatorRefLabel = "ऑपरेटर संदर्भ",
        billerLabel = "बिलर",
        categoryLabel = "श्रेणी",
        customerLabel = "ग्राहक",
        cardLabel = "कार्ड",
        billAmountLabel = "बिल राशि",
        convenienceFeeLabel = "सुविधा शुल्क",
        billNumberLabel = "बिल नंबर",
        bbpsRefLabel = "BBPS संदर्भ",
        approvalRefLabel = "स्वीकृति संदर्भ",
        senderMobileLabel = "प्रेषक मोबाइल",
        beneficiaryLabel = "लाभार्थी",
        bankLabel = "बैंक",
        accountNumberLabel = "खाता संख्या",
        ifscLabel = "IFSC",
        modeLabel = "मोड",
        transferAmountLabel = "ट्रांसफर राशि",
        verificationAmountLabel = "सत्यापन राशि",
        feeLabel = "शुल्क",
        totalLabel = "कुल",
        bankRefLabel = "बैंक संदर्भ",
        utrLabel = "UTR",
        typeLabel = "प्रकार",
        rrnLabel = "RRN",
        bankBalanceLabel = "बैंक बैलेंस",
        statementEntryPrefix = "स्टेटमेंट प्रविष्टि",
        accountHolderLabel = "खाताधारक",
        payoutAmountLabel = "पेआउट राशि",
        gstLabel = "GST",
        transactionIdLabel = "लेनदेन ID",
        refundReferenceLabel = "रिफ़ंड संदर्भ",
        reasonLabel = "कारण",
        numberLabel = "नंबर",
        accountLabel = "खाता",
        customerMobileLabel = "ग्राहक मोबाइल",
        policyNumberLabel = "पॉलिसी नंबर",
        companyAccountLabel = "कंपनी खाता",
        partnerRefLabel = "पार्टनर संदर्भ",
        remarksLabel = "टिप्पणी",
        prepaidLabel = "प्रीपेड",
        postpaidLabel = "पोस्टपेड",
        ottSubscriptionLabel = "OTT सब्सक्रिप्शन",
        cashWithdrawalLabel = "नकद निकासी",
        balanceEnquiryLabel = "बैलेंस पूछताछ",
        miniStatementLabel = "मिनी स्टेटमेंट",
        cashDepositLabel = "नकद जमा",
        moneyTransferLabel = "मनी ट्रांसफर",
        accountVerificationLabel = "खाता सत्यापन",
        payoutLabel = "पेआउट",
        netBankingLabel = "नेट बैंकिंग",
        creditToNetworkLabel = "नेटवर्क क्रेडिट",
        networkReversalLabel = "नेटवर्क रिवर्सल",
        interNetworkTransferLabel = "इंटर-नेटवर्क ट्रांसफर",
        dynamicQrLabel = "डायनामिक QR",
        cardTypeLabel = "कार्ड",
        directionCreditLabel = "क्रेडिट",
        directionDebitLabel = "डेबिट",
        statusSuccessLabel = "सफल",
        statusPendingLabel = "लंबित",
        statusFailedLabel = "विफल",
        statusReversedLabel = "रिवर्स्ड",
        openMenuContentDescription = "मेनू खोलें",
        reportsEmptyDesc = "इस अवधि के सफल लेनदेन यहाँ दिखाई देंगे।",
        reportsEmptyFilteredDesc = "चयनित फ़िल्टर से मेल खाने वाला कोई सफल लेनदेन नहीं।",
        greetingMorning = "सुप्रभात",
        greetingAfternoon = "नमस्कार",
        greetingEvening = "शुभ संध्या",
        commissionTitle = "कमीशन",
        commissionSubtitle = "कमीशन प्लान और कमाई",
        commissionPlanTab = "प्लान",
        commissionEarningsTab = "कमाई",
        commissionTotalEarnedLabel = "कुल कमाई",
        commissionTransactionsLabel = "लेनदेन",
        commissionSlabsEmptyTitle = "कोई कमीशन स्लैब नहीं",
        commissionSlabsEmptyDesc = "आपकी सक्रिय सेवाओं के कमीशन स्लैब यहाँ दिखाई देंगे।",
        commissionEarningsEmptyTitle = "इस अवधि में कोई कमाई नहीं",
        commissionEarningsEmptyDesc = "इस अवधि में अर्जित कमीशन यहाँ दिखाई देगा।",
        commissionSlabRangeLabel = "राशि सीमा",
        commissionSlabRateLabel = "दर",
        commissionKindCommission = "कमीशन",
        commissionKindCharge = "शुल्क",
        commissionAbovePrefix = "से अधिक",
        deviceBookingsSection = "डिवाइस बुकिंग",
        deviceCatalogueSection = "उपलब्ध डिवाइस",
        deviceBookingsEmptyTitle = "कोई डिवाइस बुकिंग नहीं",
        deviceBookingsEmptyDesc = "आपकी RD और mATM डिवाइस बुकिंग यहाँ दिखाई देंगी।",
        deviceCatalogueEmptyTitle = "कैटलॉग में कोई डिवाइस नहीं",
        deviceStatusAvailable = "उपलब्ध",
        deviceStatusUnavailable = "अनुपलब्ध",
        deviceQuantityLabel = "मात्रा",
        deviceCourierLabel = "कूरियर",
        deviceTrackingLabel = "ट्रैकिंग",
        deviceKindRd = "RD स्कैनर",
        deviceKindMatm = "mATM",
        devices = DeviceMessageSet(
            ordersTab = "ऑर्डर",
            subscriptionTab = "सब्सक्रिप्शन",
            dispatchTab = "डिस्पैच",
            subscriptionsEmptyTitle = "कोई सब्सक्रिप्शन नहीं",
            subscriptionsEmptyDesc = "सक्रिय और समाप्त डिवाइस सब्सक्रिप्शन यहाँ दिखाई देंगे।",
            subscriptionPlanLabel = "प्लान",
            subscriptionSerialLabel = "सीरियल",
            subscriptionStartsLabel = "शुरू तिथि",
            subscriptionEndsLabel = "समाप्ति तिथि",
            subscriptionRenewsLabel = "नवीनीकरण तिथि",
            subscriptionStatusActive = "सक्रिय",
            subscriptionStatusExpired = "समाप्त",
            subscriptionStatusPending = "लंबित",
            subscriptionStatusCancelled = "रद्द",
            dispatchFormTitle = "सब-एजेंट को डिस्पैच करें",
            dispatchOrderLabel = "ऑर्डर",
            dispatchOrderSelectHint = "ऑर्डर चुनें",
            dispatchNoOrdersTitle = "डिस्पैच के लिए कोई ऑर्डर उपलब्ध नहीं",
            dispatchNoOrdersDesc = "शेष यूनिट वाले ऑर्डर यहाँ दिखाई देंगे।",
            dispatchRemainingFormat = "%d शेष",
            dispatchMobileLabel = "सब-एजेंट मोबाइल",
            dispatchMobilePlaceholder = "10 अंकों का मोबाइल नंबर",
            dispatchLookupLabel = "खोजें",
            dispatchLookingUpLabel = "खोजा जा रहा है…",
            dispatchRecipientLabel = "प्राप्तकर्ता",
            dispatchShippingLabel = "शिपिंग विवरण",
            dispatchShippingPlaceholder = "कूरियर, ट्रैकिंग या डिलीवरी पता",
            dispatchQuantityLabel = "मात्रा",
            dispatchSubmitLabel = "डिवाइस डिस्पैच करें",
            dispatchSubmittingLabel = "डिस्पैच हो रहा है…",
            dispatchTpinTitle = "डिवाइस डिस्पैच सत्यापित करें",
            dispatchPendingTitle = "डिस्पैच स्थिति लंबित",
            dispatchCheckStatusLabel = "स्थिति जाँचें",
            dispatchCheckingStatusLabel = "जाँच हो रही है…",
            dispatchRetryLabel = "TPIN से पुनः प्रयास करें",
            dispatchHistoryTitle = "डिस्पैच इतिहास",
            dispatchHistoryEmptyTitle = "अभी कोई डिस्पैच नहीं",
            dispatchHistoryEmptyDesc = "सब-एजेंटों को डिस्पैच किए गए डिवाइस यहाँ दिखाई देंगे।",
            dispatchReceiptTitle = "डिवाइस डिस्पैच रसीद",
            dispatchStatusRecorded = "दर्ज",
            dispatchDeviceLabel = "डिवाइस",
            dispatchBookingIdLabel = "ऑर्डर ID",
            dispatchOrderRequired = "शेष यूनिट वाला ऑर्डर चुनें।",
            dispatchMobileInvalid = "मान्य 10 अंकों का मोबाइल नंबर दर्ज करें।",
            dispatchRecipientRequired = "पहले सब-एजेंट खोजें और पुष्टि करें।",
            dispatchShippingRequired = "शिपिंग विवरण दर्ज करें (1–500 अक्षर)।",
            dispatchShippingInvalid = "केवल प्रिंट करने योग्य अंग्रेज़ी अक्षर उपयोग करें (अधिकतम 500)।",
            dispatchQuantityInvalidFormat = "1 से %d के बीच मात्रा दर्ज करें।",
        ),
    )

    fun forLang(lang: String): DashboardMessageSet =
        if (lang.equals("hi", ignoreCase = true)) hi else en

    fun forLocale(locale: Locale = Locale.getDefault()): DashboardMessageSet =
        if (locale.language.equals("hi", ignoreCase = true)) hi else en
}

@Composable
fun rememberDashboardStrings(): DashboardMessageSet {
    val config = LocalConfiguration.current
    val locale = config.locales[0] ?: Locale.getDefault()
    return DashboardStrings.forLocale(locale)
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

    fun label(code: String, lang: String = "en"): String {
        val hi = lang.equals("hi", ignoreCase = true)
        return when (code) {
            "recharge" -> if (hi) "रीचार्ज" else "Recharge"
            "bbps" -> "BBPS"
            "bc", "dmt" -> if (hi) "मनी ट्रांसफर" else "Money transfer"
            "settlement" -> if (hi) "सेटलमेंट" else "Settlement"
            "aeps" -> "AePS"
            "upi" -> if (hi) "UPI कैश" else "UPI cash"
            "pg" -> if (hi) "कार्ड पे" else "Card pay"
            "insurance" -> if (hi) "बीमा" else "Insurance"
            "cms" -> if (hi) "कलेक्शन" else "Collection"
            "network" -> if (hi) "नेटवर्क" else "Network"
            "credit" -> if (hi) "वॉलेट लोड" else "Load wallet"
            else -> code.replaceFirstChar { it.uppercaseChar() }
        }
    }
}

data class SecurityChangeMessageSet(
    val changePasswordTitle: String,
    val changePasswordSubtitle: String,
    val changePasswordHelp: String,
    val passwordPasteBlocked: String,
    val currentPasswordLabel: String,
    val newPasswordLabel: String,
    val confirmPasswordLabel: String,
    val changePasswordSubmit: String,
    val changingPasswordLabel: String,
    val currentPasswordRequired: String,
    val newPasswordTooShort: String,
    val confirmPasswordMismatch: String,
    val passwordChangedTitle: String,
    val passwordChangedMessage: String,
    val changeTpinTitle: String,
    val changeTpinSubtitle: String,
    val setupTpinTitle: String,
    val setupTpinSubtitle: String,
    val tpinChangeOtpHelp: String,
    val tpinSetupHelp: String,
    val sendOtpLabel: String,
    val sendingOtpLabel: String,
    val resendOtpLabel: String,
    val resendInFormat: String,
    val sendsLeftFormat: String,
    val otpLabel: String,
    val newTpinLabel: String,
    val confirmTpinLabel: String,
    val changeTpinSubmit: String,
    val changingTpinLabel: String,
    val setupTpinSubmit: String,
    val settingUpTpinLabel: String,
    val otpRequiredError: String,
    val tpinSixDigitsError: String,
    val tpinConfirmMismatchError: String,
    val tpinChangedTitle: String,
    val tpinChangedMessage: String,
    val tpinSetupTitleSuccess: String,
    val tpinSetupMessageSuccess: String,
    val attemptsLeftFormat: String,
)

object SecurityChangeStrings {
    val en = SecurityChangeMessageSet(
        changePasswordTitle = DashboardStrings.changePasswordTitle,
        changePasswordSubtitle = DashboardStrings.changePasswordSubtitle,
        changePasswordHelp = DashboardStrings.changePasswordHelp,
        passwordPasteBlocked = DashboardStrings.passwordPasteBlocked,
        currentPasswordLabel = DashboardStrings.currentPasswordLabel,
        newPasswordLabel = DashboardStrings.newPasswordLabel,
        confirmPasswordLabel = DashboardStrings.confirmPasswordLabel,
        changePasswordSubmit = DashboardStrings.changePasswordSubmit,
        changingPasswordLabel = DashboardStrings.changingPasswordLabel,
        currentPasswordRequired = DashboardStrings.currentPasswordRequired,
        newPasswordTooShort = DashboardStrings.newPasswordTooShort,
        confirmPasswordMismatch = DashboardStrings.confirmPasswordMismatch,
        passwordChangedTitle = DashboardStrings.passwordChangedTitle,
        passwordChangedMessage = DashboardStrings.passwordChangedMessage,
        changeTpinTitle = DashboardStrings.changeTpinTitle,
        changeTpinSubtitle = DashboardStrings.changeTpinSubtitle,
        setupTpinTitle = DashboardStrings.setupTpinTitle,
        setupTpinSubtitle = DashboardStrings.setupTpinSubtitle,
        tpinChangeOtpHelp = DashboardStrings.tpinChangeOtpHelp,
        tpinSetupHelp = DashboardStrings.tpinSetupHelp,
        sendOtpLabel = DashboardStrings.sendOtpLabel,
        sendingOtpLabel = DashboardStrings.sendingOtpLabel,
        resendOtpLabel = DashboardStrings.resendOtpLabel,
        resendInFormat = DashboardStrings.resendInFormat,
        sendsLeftFormat = DashboardStrings.sendsLeftFormat,
        otpLabel = DashboardStrings.otpLabel,
        newTpinLabel = DashboardStrings.newTpinLabel,
        confirmTpinLabel = DashboardStrings.confirmTpinLabel,
        changeTpinSubmit = DashboardStrings.changeTpinSubmit,
        changingTpinLabel = DashboardStrings.changingTpinLabel,
        setupTpinSubmit = DashboardStrings.setupTpinSubmit,
        settingUpTpinLabel = DashboardStrings.settingUpTpinLabel,
        otpRequiredError = DashboardStrings.otpRequiredError,
        tpinSixDigitsError = DashboardStrings.tpinSixDigitsError,
        tpinConfirmMismatchError = DashboardStrings.tpinConfirmMismatchError,
        tpinChangedTitle = DashboardStrings.tpinChangedTitle,
        tpinChangedMessage = DashboardStrings.tpinChangedMessage,
        tpinSetupTitleSuccess = DashboardStrings.tpinSetupTitleSuccess,
        tpinSetupMessageSuccess = DashboardStrings.tpinSetupMessageSuccess,
        attemptsLeftFormat = DashboardStrings.attemptsLeftFormat,
    )

    val hi = SecurityChangeMessageSet(
        changePasswordTitle = "पासवर्ड बदलें",
        changePasswordSubtitle = "अपना पोर्टल और साइन-इन पासवर्ड अपडेट करें",
        changePasswordHelp = "8–20 अक्षर, जिनमें कम से कम एक अंग्रेज़ी अक्षर और एक अंक हो।",
        passwordPasteBlocked = "पासवर्ड पेस्ट नहीं किया जा सकता। कृपया टाइप करें।",
        currentPasswordLabel = "वर्तमान पासवर्ड",
        newPasswordLabel = "नया पासवर्ड",
        confirmPasswordLabel = "नया पासवर्ड दोहराएँ",
        changePasswordSubmit = "पासवर्ड अपडेट करें",
        changingPasswordLabel = "अपडेट हो रहा है…",
        currentPasswordRequired = "अपना वर्तमान पासवर्ड दर्ज करें।",
        newPasswordTooShort = "8–20 अक्षर, जिनमें कम से कम एक अंग्रेज़ी अक्षर और एक अंक हो।",
        confirmPasswordMismatch = "दोनों पासवर्ड मेल नहीं खाते।",
        passwordChangedTitle = "पासवर्ड बदल गया",
        passwordChangedMessage = "आपका पासवर्ड अपडेट हो गया है। अन्य सभी सत्र साइन आउट कर दिए गए हैं।",
        changeTpinTitle = "TPIN बदलें",
        changeTpinSubtitle = "SMS OTP से सत्यापित करें और नया 6-अंकीय TPIN सेट करें",
        setupTpinTitle = "TPIN सेट करें",
        setupTpinSubtitle = "लेनदेन के लिए 6-अंकीय TPIN सेट करें",
        tpinChangeOtpHelp = "अपने पंजीकृत मोबाइल नंबर पर 6-अंकीय OTP भेजें, फिर अपना नया 6-अंकीय TPIN दर्ज करें।",
        tpinSetupHelp = "6-अंकीय लेनदेन पिन चुनें। दोहराए या क्रमिक अंक न डालें और अपना साइन-इन PIN दोबारा न उपयोग करें।",
        sendOtpLabel = "OTP भेजें",
        sendingOtpLabel = "भेजा जा रहा है…",
        resendOtpLabel = "OTP पुनः भेजें",
        resendInFormat = "%d सेकंड में पुनः भेजें",
        sendsLeftFormat = "%d OTP शेष",
        otpLabel = "SMS OTP",
        newTpinLabel = "नया 6-अंकीय TPIN",
        confirmTpinLabel = "6-अंकीय TPIN दोहराएँ",
        changeTpinSubmit = "TPIN अपडेट करें",
        changingTpinLabel = "अपडेट हो रहा है…",
        setupTpinSubmit = "TPIN सहेजें",
        settingUpTpinLabel = "सहेजा जा रहा है…",
        otpRequiredError = "6-अंकीय OTP दर्ज करें।",
        tpinSixDigitsError = "6-अंकीय TPIN दर्ज करें।",
        tpinConfirmMismatchError = "दोनों TPIN मेल नहीं खाते।",
        tpinChangedTitle = "TPIN बदल गया",
        tpinChangedMessage = "आपका TPIN अपडेट हो गया है। अन्य सभी सत्र साइन आउट कर दिए गए हैं।",
        tpinSetupTitleSuccess = "TPIN सेट हो गया",
        tpinSetupMessageSuccess = "आपका TPIN अब सक्रिय है। अन्य सभी सत्र साइन आउट कर दिए गए हैं।",
        attemptsLeftFormat = "%d प्रयास शेष",
    )

    fun forLang(lang: String): SecurityChangeMessageSet =
        if (lang.equals("hi", ignoreCase = true)) hi else en
}

@Composable
fun rememberSecurityChangeStrings(): SecurityChangeMessageSet {
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    return SecurityChangeStrings.forLang(lang)
}
