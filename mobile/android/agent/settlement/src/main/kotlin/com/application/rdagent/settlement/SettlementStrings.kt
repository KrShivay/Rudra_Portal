package com.application.rdagent.settlement

/**
 * User-facing strings for Settlement module.
 */
object SettlementStrings {
    const val title = "Settlement"
    const val addAccountTitle = "Add bank account"
    const val reviewPayoutTitle = "Review payout"
    const val pendingTitle = "Settlement pending"
    const val receiptTitle = "Settlement receipt"

    const val quickAddLabel = "Quick add"
    const val manualAddLabel = "Manual add"

    const val searchBankDirectory = "Find IFSC by bank & branch"
    const val bankDirectoryTitle = "Find IFSC"
    const val selectBankLabel = "Bank"
    const val selectStateLabel = "State"
    const val selectDistrictLabel = "District"
    const val selectBranchLabel = "Branch"

    const val bankNameLabel = "Bank name"
    const val bankNamePlaceholder = "Enter bank name"
    const val ifscLabel = "IFSC"
    const val ifscPlaceholder = "e.g. HDFC0000240"
    const val accountNumberLabel = "Account number"
    const val accountNumberPlaceholder = "6 to 25 letters or digits"
    const val confirmAccountNumberLabel = "Confirm account number"
    const val confirmAccountNumberPlaceholder = "Re-enter account number"
    const val holderNameLabel = "Account holder name"
    const val holderNamePlaceholder = "Enter name as per bank records"

    const val chequeSectionTitle = "Cancelled cheque or bank proof"
    const val chequeHelper = "Upload PNG, JPEG or PDF (up to 1 MB)."
    const val pickCamera = "Camera"
    const val pickGallery = "Gallery"
    const val pickFile = "PDF / File"
    const val clearSlip = "Remove"

    const val slipRequiredError = "Upload a cancelled cheque or bank document."
    const val slipTypeError = "Choose a PNG, JPEG or PDF file."
    const val slipSizeError = "Choose a file no larger than 1 MB."
    const val bankNameError = "Enter a valid bank name."
    const val ifscFormatError = "Enter a valid 11-character IFSC."
    const val ifscLookupRequiredError = "Look up a valid IFSC first."
    const val accountNumberError = "Enter 6 to 25 letters or digits."
    const val confirmAccountNumberError = "The account numbers do not match."
    const val holderNameError = "Enter the account holder name."
    const val otpCodeError = "Enter the 6-digit OTP."

    const val otpMismatchTitle = "Name verification needed"
    const val sendOtpButton = "Send OTP"
    const val otpCodeLabel = "SMS OTP"
    const val otpCodePlaceholder = "6-digit OTP"
    const val verifyOtpButton = "Verify OTP & add"
    const val resendOtpButton = "Resend OTP"

    const val submitManualButton = "Submit with TPIN"
    const val submitManualBusy = "Submitting…"
    const val authorizeManualTitle = "Authorize manual bank account"

    const val pendingAccountsHeader = "Pending approval"
    const val deniedAccountsHeader = "Denied accounts"
    const val pendingStatus = "Pending"
    const val deniedStatus = "Denied"
    const val activeStatus = "Active"

    fun accountLimitMessage(max: Int): String =
        "You can have up to $max active or pending accounts. Delete an active account to add another."

    fun coolingDownHint(hours: Long): String =
        "New accounts have a ${hours}-hour waiting period before payouts are enabled."
}
